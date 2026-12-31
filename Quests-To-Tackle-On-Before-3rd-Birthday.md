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
- **Code it touches (13.058):** `uhub-api/server/chat.ts`, `chat-rooms.ts`; browser chat modal in `includes/uhub/src/features/hub/` + `lib/` socket helper.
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
- **Code it touches (13.058):** `local-preview/lag-watch.mjs`, `uhub-api/server/lag-trace.ts`, `local-preview/mu-plugins/uminion-lag-trace.php` (protected), `docker-compose.preview.yml`.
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
- **Code it touches (13.058):** `scripts/make-web-pictures.cjs`, `includesUserPictures/`, `uhub-api/scripts/init-data.cjs` (`web-pictures-v1`), both Dockerfiles, store picture code in `QuadrantsModal.tsx`.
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
- **Code it touches (13.058):** `includes/uhub/src/main.tsx`.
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
- **Code it touches (13.058):** `includes/uhub/src/features/memebox/TheMemeBoxRenderer.tsx` + MemeBox pieces, `uhub-api/server/memes.ts`, `memebox.sqlite`.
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
- **Code it touches (13.058):** `uhub-api/server/chat.ts`, `index.ts` (Socket.IO), browser socket client, nginx/Apache proxy (`/socket.io`).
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
- **Code it touches (13.058):** `includes/uhub/src/features/hub/BroadcastView.tsx`, `QuadrantsModal.tsx`, `stores-data.ts`, `uhub-api/server/products.ts`.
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
- **Code it touches (13.058):** `uhub-api/server/picture-assets.ts`, `media-upload` helpers, `uhub-api/scripts/init-data.cjs`.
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
- **Code it touches (13.058):** README sections 14–15 only (no code).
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
- **Code it touches (13.058):** `uhub-api/server/db.ts` (query log).
- **What:** `log: ['query', 'error']` in [db.ts](uhub-api/server/db.ts) writes every SQL query to the console. Many routes add more `console.log` lines; products logs whole request bodies.
- **Plan:** log only errors in production. Allow query logging only when a `DEBUG` env var is set. Trim the noisy route logs.
- **DONE (13.020):** the main database logs errors only.

### [x] Quest 7: SQLite WAL mode, indexes and one-query-per-item loops (1-N)
- **Code it touches (13.058):** `uhub-api/server/db.ts` (WAL), `scripts/init-data.cjs` (indexes), routes with per-item loops (`memes.ts`, `chat.ts`).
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
- **Code it touches (13.058):** `uhub-api/server/memes.ts`, one-time script in `uhub-api/scripts/`.
- **What:** old MemeBox posts store images as base64 text inside `MemeImplementation001Images`, so a post-list response can be megabytes. **Measured (13.010):** the viral feed is **26.8 MB** per request with production data. Newer uploads are already files under `uploads/memes`.
- **Plan:**
  - Write a one-time, idempotent migration: decode → run the media sanitizer → write the file → replace `image_url` with `/api/uploads/memes/<uuid>.<ext>`.
  - Back up `memebox.sqlite` and the media folder first. Verify the post counts and that every image displays.
- **DONE in the local preview (13.016):** one-time move of every base64 picture into `uploads/memes/` files, with a full backup first (86 moved in the preview). Production runs it on the first start after the push.

### [x] Quest 9: Stop holding big uploads in memory (1-O)
- **Code it touches (13.058):** `uhub-api/server/index.ts` (upload reader), `streamed-uploads.ts`, `media-upload` helpers.
- **What:** `express-fileupload` keeps whole files in RAM with a 50 GB limit, and `express.json` / `urlencoded` also allow 50 GB ([server/index.ts](uhub-api/server/index.ts)). One large upload can stall or crash the API container.
- **Plan:**
  - Use temporary files on disk (`useTempFiles`) for the routes still using `express-fileupload`.
  - Set JSON and form limits to about 1 MB.
  - Leave the MemeBox and photo streaming uploads, which already stream to disk, unchanged.
- **Session 2 (13.011):** a single MemeBox upload took 46 s, and a stored meme image is 68.7 MB. Add a sensible upload size cap and server-side resizing (pairs with Quest 2).
- **DONE (13.020):** general uploads use temporary files instead of memory.

### [x] Quest 12: Split the 1.3 MB bundle (1-P)
- **Code it touches (13.058):** `includes/uhub/vite.config.js`, lazy imports in the hub file, `dist/chunks/`.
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
- **Code it touches (13.058):** `includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx`, `features/hub/*`.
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
- **Code it touches (13.058):** `includes/uhub/src/features/custom-buttons/CustomButtonGrid.tsx` (+ `CustomButtonGridHost`).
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
- **Code it touches (13.058):** `wp-content/themes/astra-child/front-page.php` (protected: Salem's OK needed).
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

**Game plan (13.057, Salem L): README section 21 "WooCommerce game plan"** puts the quests of this part (15, 73, 16, 17, 5, 11, 47) and the
safety quests they depend on (20, 41, 27) in one order, with the decisions Salem makes first.

### [x] Quest 15: Remove every `page001`; use `uminion.com` only (1-A, 2-H)
- **Done in V3.06 (README 21.014): every page001 link, name and saved database address now points at www.uminion.com.**
- **Code it touches (13.058):** Every file containing `page001` (search the whole repo + DB rows): front-page.php (protected), `includes/uhub/src/**`, `uhub-api/server/**`, `scripts/`, README; internal id `emojiLineForGitHubQuest34onFrontPage001` in front-page.php + `{U}main.tsx`/`boot.ts`.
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

### [x] Quest 16: Connect stores #01–#30 and the Main Cart to WooCommerce (1-B, 1-D)
- **Done in V3.06 (README 21.007, 21.008, 21.011): WooCommerce is the source of truth by SKU, right-side checkout panel with Stripe, seller escrow 97/3 with payouts by user id 1. VPS steps: README 21.023.**
- **Code it touches (13.058):** `includes/uhub/src/features/hub/QuadrantsModal.tsx`, `stores-data.ts`, cart links in `includes/uhub/src/features/custom-buttons/` + carousels, `uhub-api/server/products.ts`; WordPress/WooCommerce (README section 21); `astra-child/inc/` (new file, not the protected ones).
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

~~Quest 73 was here.~~ Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16).

### [x] Quest 17: ⚠ DANGEROUS. Million-Pixel: no free PixelTickets; tickets only by purchase (2-I, 3-B)
- **Done in V3.06 (README 21.010): new accounts start at 0, the first 300 got 1, tickets are WooCommerce products PIXELTICKETS-<N>; the board opens only by user 1's switch (the `userId !== 1` line stays).**
- **22.037 (v3.6.9, Salem 2026-12-17):** the first-300 gift is **taken back** (everyone at 0 until Salem has tested; bringing it back = Quest 153), and
  Salem's own ticket products ("Pro- 1 BlackTicket = 1 PixelTicket" … "Pro- 1 DoubleDiamondTicket = 1,000 PixelTickets") count by their **name**
  ("= N PixelTicket(s)" at the end), after the SKU and the `_uhub_pixeltickets` meta. The board is still closed.
- **22.038 (Salem 2026-12-17):** Home → My Inventory now shows the member's PixelTickets (the same balance the board uses), the pixel popup says
  Empty / Taken / Full, the cost and the layer, and Traffic page 20 logs every pack, ticket and coat. Salem tests the board next (README 22.038).
  "Inventory needs easy way to add items, so other 10,000 buttons can add items to inventory": `uhub-api/server/inventory.ts` `addInventoryItem`.
- **Code it touches (13.058):** `uhub-api/server/million-pixel.ts` (`ensureInventory`), `includes/uhub/src/features/hub/MillionPixelView.tsx`, a new webhook route in `uhub-api/server/` + WooCommerce.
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

### [x] Quest 153: Bring back the first-300 PixelTicket gift, on Salem's word (Salem, 2026-12-17, README 22.037)
- **Done another way (22.050, Salem 2026-12-20):** "Lets also give first 1,000ppl who signup to our website uminion, to also be given 3 blacktickets each"
  with a welcome umiMail. `uhub-api/server/welcome-gift.ts` gives 3 Black PixelTickets once to each of the first 1,000 accounts (sign-up order, the
  accounts that existed before included), ledger ref `welcome:first1000:<id>`, source `welcome`. The old first-300 gift stays taken back. The rest of
  this quest is kept below as it was written.
- **What brought it up:** Salem: "its 0 tickets even for first 300 accounts till i test it. Then reimplement later." 22.037 took the gift (1 PixelTicket
  for each of the first 300 accounts, given once in 21.010) back, with one ledger row each (`gift-removed:first300:<id>`).
- **What:** once Salem has tested buying tickets and says so, give the first 300 accounts (lowest ids) 1 PixelTicket each again, once: a new start-up step
  in `uhub-api/scripts/init-sweep-batches.cjs` that adds 1 with a new ledger ref per account (for example `gift-again:first300:<id>`), so it can never
  happen twice. Salem may pick another number of tickets or accounts then.
- **Code it touches:** `uhub-api/scripts/init-sweep-batches.cjs` (`takeBackFirst300Gift` is the model), `PixelTicketLedger`, `MillionPixelUserTickets`.
- **Done when:** Salem has said to, every one of the first 300 accounts holds the gift exactly once, and the ledger adds up to every balance.

### [x] Quest 154: Open TheGardenBux to everyone and move the wrench to button 24, on Salem's word (Salem, 2026-12-17, README 22.041)
- **Done (README 22.042, 2026-12-18, Salem):** the wrench is button 24; the Million-Pixel switch (Admin Hub → Store → Switches) opens TheGardenBux too, so one press gives every member the palm tree and the bee.
- **What brought it up:** Salem: "when it gets approved; we will "move the wrench button" from button 14 and make it replace "button 24"". TheGardenBux
  (22.041) is user id 1's only while Salem tests it: the bee shows on button 14 for user id 1, everyone else keeps the wrench (GitHub link).
- **What:** set SecretSettings `gardenbux_open` = `yes` (the server then lets every logged-in member post and vote), show the bumblebee on green on
  button 14 for every logged-in member (logged-out visitors: decide with Salem), and move the wrench and its GitHub link to replace button 24 on page 1.
  Update adminHelp `gardenbux` and README 22.041.
- **Code it touches:** `includes/uhub/src/features/custom-buttons/CustomButtonGrid.tsx` (`buttonFace` cases 14 and 24, the `uhub-gardenbux-button` class),
  `custom-button-actions.ts` (button 14 → `openGardenBux`, the external link 14 → 24), `uhub-api/server/gardenbux.ts` (`mayUseGardenBux`), SecretSettings.
- **Done when:** Salem has approved it, every member sees the bee on 14 and can post and vote, the wrench opens GitHub from button 24, and the
  Black tickets still add up on Traffic page 21's ticket check.

### [~] Quest 5: Caching for the VPS app: uHub bundle, uploads, media and public API reads (2-C)
- **Code side done (README 22.018, 2026-12-16):** uploads and originals are kept a year ("immutable"; file names are never reused); the photo library stays no-store; the public lists (store products, UnionNews#14 images, home buttons, site pages) are kept 60 seconds by the visitor's own browser, and an unchanged answer is a tiny 304. Tested in `sweep-batch4.test.mjs`. **Left for the VPS:** nginx/Apache cache rules (README 22.018). ~~the emoji cache length (Salem)~~ Settled (22.026, Salem): emoji
  pictures are kept 24 hours (`apache-uhub-proxy.conf`), and the privacy page says so.
- **Code it touches (13.058):** Apache/nginx config on the VPS, `includes/uhub/vite.config.js` (fingerprints), `uhub-api/server/index.ts` (cache headers), `deploy-vps.sh`.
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

~~Quest 11 was here.~~ Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16).

---

## Part 3: Reliability, deploys and code health

### [x] Quest 40: Make the code itself refuse to mix preview and production (3-A)
- **13.059:** `UMINION_ENVIRONMENT` in both Compose files + a `.uminion-environment` mark in each data volume; the API refuses to start on the other kind's volume (uhub-api + pantry-api). Warning #1 in README 13.000 struck out. (done in the preview, README 13.059; live after Salem's push)
- **Code it touches (13.058):** `uhub-api/server/index.ts` (start-up guard), `docker-compose*.yml`, `.env` files on each machine, `scripts/deploy-vps.sh`.
- **What:** nothing in the code knows whether it's the preview or production. The safety today comes only from separate computers and from which Compose file is run (see README 13.000 Open warnings). One wrong command could point test code at real data, or the reverse, and nothing would stop it.
- **Plan:**
  - Add an `UMINION_ENVIRONMENT` setting, `production` or `preview`, written into each Compose file. uhub-api and pantry-api refuse to start without it, print it at startup, and report it in their health check.
  - Mark each data volume on first start: write a small file such as `.uminion-environment` into the data folder. If a container's setting doesn't match its volume's mark, it refuses to start. This stops the preview from opening production data, and production from opening preview data.
  - The preview shows a visible "PREVIEW – local test data" banner, so nobody mistakes it for the live site.
  - `launch.ps1` refuses to run if Docker is pointed at a remote machine (`docker context show` must be local). `deploy-vps.sh` confirms it is starting `production`.
  - Document how to reset only the preview's data (never production's), and add tests.
- **Done when:** each mismatch has been tried in the preview and was refused, and the README warning #1 is removed in this quest's change-log entry.

### [x] Quest 22: Delete the five unused components (1-EE)
- **Code it touches (13.058):** Five deleted components (13.029).
`MainHubUpgradeV001ForMyProfileModal.tsx`, `MainHubUpgradeV001ForSisterUnionRoutes.tsx`, `MyStoreView.tsx`, `MyStoreAddProductForm.tsx`, `MyStoreProductSection.tsx`. Re-check for importers first, delete them, rebuild, and run the tests.
- **Done (13.029):** the five files are deleted. `MainHubUpgradeV001ForChatModal.tsx` was only used by one of them and is now unused too (left for Salem to decide).
- **The six old `MainHubUpgradeV001For…` files were deleted too (Salem, 2026-12-12, README 13.039)** after a deep check found nothing connected.

### [x] Quest 23: Remove the production debug patches (1-FF)
- **Code it touches (13.058):** `uhub-api/server/*.ts` debug patches (13.029).
- In [uhub-api/server/index.ts](uhub-api/server/index.ts): `sanitizeStringRoute`, `patchMethodOn` and the Router prototype patching.
- In [pantry-api/server/index.ts](pantry-api/server/index.ts): the path-to-regexp `parse` patch and `installMountLogging`.
- **Done (13.029):** removed from both servers. Every route is registered with a plain written path, so the patches never changed anything; the pantry ones only wrote log lines.
### [x] Quest 24: One authentication middleware (1-GG)
- **Code it touches (13.058):** `uhub-api/server/auth-middleware.ts`.
`server/index.ts` defines its own `authMiddleware`, which duplicates `authenticate` in [auth-middleware.ts](uhub-api/server/auth-middleware.ts), and several modules read `JWT_SECRET` separately. Keep one middleware and one place that reads the secret.
- **Done (13.029):** `auth-middleware.ts` is the one login check (`authenticate`, `authenticateOptional`, `readTokenUser`) and the one place that reads the sign-in secret. `index.ts`, `memes.ts`, `auth.ts` and `chat.ts` use it. 401 answers carry both `message` and `error`. The weak fallback secret is left for the security quests.
### [x] Quest 25: Gradually split the giant files (1-HH)
- **Code it touches (13.058):** Hub file, `features/hub/`, `features/custom-buttons/`, `MillionPixelView.tsx`, `SnakeGame.tsx`.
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
- **Code it touches (13.058):** `includes/uhub/src/features/umimatch/*`, `uhub-api/server/umimatch*.ts`.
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

### [x] Quest 48: UnionRadio overhaul (before security; 6-D/H)
- **Code it touches (13.058):** `includes/uhub/src/lib/radio-engine.ts`, `features/unionradio/*`, `uhub-api/server/unionradio*.ts`, `broadcasts.ts`.
- **Done in the preview (13.053, 2026-12-14, Salem's go-ahead + spec):** the new UnionRadio (channels, talk channel, favorites, follows,
  reminders, archive search, tag stations, covers, lock-screen controls, the pulsing U). What it does and where everything went: README 13.053.
  ~~The old front-page radio stays paused (Quest 79 decides its removal)~~ (out of date, 13.054: the old front-page radio, its pause guard and the
  old uHub `UnionRadioPlayer.tsx` are commented out, to be deleted before the push); legacy entries are removed by Quest 82.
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

### [x] Quest 78: Legacy UnionRadio entries in development only ("legacyUnionRadioEntriesBeforeV3.4..5+") (Salem, 2026-12-14)
- **Code it touches (13.058):** `local-preview/seed-legacy-unionradio.cjs`, `legacy` column (`init-data.cjs`), `unionradio.ts` (legacy filter).
- **Done (13.053):** `local-preview/seed-legacy-unionradio.cjs` (refuses unless `UMINION_SITE_COPY=preview`): 39 sound files + logos, every row
  `legacy = 1`, aired on their upload dates, named from the files ("Legacy UnionRadio #N (date)"; the real titles are only in production MySQL);
  `--demo` puts some on air, `--remove` deletes all. They play, archive and vote in the preview; `git ls-files` has none of them. ~~The 44 WAV
  recordings in `Folders4Claude\uploads` were not loaded (the go-ahead named URTesting); say the word and the script takes that folder too.~~
  (out of date, 13.054: all 44 loaded on Salem's yes: 17 are real WAV; 27 are WebM recordings saved under a .wav name with no length inside,
  so the script copies each once, unchanged sound, into `<name>.fixed.webm` inside the preview folder and uses that.)
- **Why (Salem):** prove the whole flow (upload → schedule → play → archive → votes) with real old entries before anything new goes live.
- **Source:** Salem's `Documents\Folders4Claude\URTesting001\uploads` (31 M4A, 8 MP3, 36 logo pictures; names are PHP `uniqid` stamps, about
  April–October 2025) and `Folders4Claude\uploads` (44 WAV browser recordings). Titles, descriptions, air times and votes are only in production
  MySQL (`audios`, `AudioUserVotes`); the preview's MariaDB has none of them. Ask Salem whether to export those rows for the preview, or to
  name the entries from their files.
- **Rules (Salem):** every one of these files is labelled `legacyUnionRadioEntriesBeforeV3.4..5+`; **none may ever reach production or GitHub.**
  A seed script copies them into the preview's data volume only, and refuses to run unless a preview-only switch is set in
  `docker-compose.preview.yml` (until Quest 40 the computers are the only other guard). The rows get a `legacy` mark so Quest 82 can find them all.
- **Done when:** the legacy entries play, archive and vote in the preview, and a check proves none of the files is tracked by git.

### [x] Quest 79: One UnionRadio, in its own folder, modelled on the old front-page radio (Salem B + C, 2026-12-14)
- **Done (README 22.011, 2026-12-16):** nothing left to build: the one radio lives in `features/unionradio/`, the old front-page radio and the legacy rows are gone (Quests 82 and 114).
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`; front-page.php's old radio (protected, commented out).
- **13.053:** the one radio is built in `includes/uhub/src/features/unionradio/` (screen loaded only when opened; `lib/radio-engine.ts` always
  loaded, holds the one `<audio>`), with Express routes (`uhub-api/server/unionradio.ts`) instead of the PHP. **Still to decide (Salem):** remove
  the old front-page radio markup + its JS (still paused, `window.UNIONRADIO_PAUSED = true`); the old GIF logo rotation and "logo as the record
  button" were not carried over (the new one has Record + cover art); video (`#submitVideo`) → unionTV (Quest 102).
- **13.054 (Salem F/G/O/S: "there should only be the upgraded one"):** the old front-page radio (markup, ~5,900 lines of JS, the Quest 50 pause
  guard), the uHub's old `UnionRadioPlayer.tsx` and four old Express player routes are **commented out**, page and tests checked with no errors.
  **Delete the commented blocks before the push** once Salem calls the UnionRadio upgrade done (search `OUT OF DATE, COMMENTED OUT (README 13.054)`).
  GIF logo rotation → optional Quest 112. The 24 legacy PHP files in `includes/` are listed in README 13.054 (not touched; production uses
  `/root/private-includes`).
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

### [x] Quest 80: Playback order, never cut off, 3-second preload (Salem, 2026-12-14)
- **Code it touches (13.058):** `includes/uhub/src/lib/radio-engine.ts` (queue, preload/warm-up, retry), `uhub-api/server/unionradio-rules.ts`.
- **Done (13.053), changed by Salem's spec:** the "newest first" order became **channels** (most-favorited broadcast = Channel 1). Your default
  channel is a show from a broadcast you favorited or a broadcaster you follow, otherwise Channel 1. Never cut off; 3 s gap with the next loading.
- **Order:** a new visitor hears the most recently uploaded episode first. A logged-in member hears their favorited broadcasters' newest
  episodes first, then everyone else's newest. (A "favorite broadcaster" list does not exist yet; today favorites are per episode,
  `UserBroadcastEpisodeFavorites`. Add it here.)
- **Never interrupted:** an episode always plays to its end; anything newer waits its turn.
- **Between episodes:** 3 seconds of quiet while the next one preloads.
- **Played:** "marks played for everyone" is fine (Salem): `last_played_at` / `play_count` are shared.
- **Browsers:** sound can only start after the visitor has tapped or clicked the page once (every browser's autoplay rule); the mute button starts muted.
- **Done when:** both orders, the no-interruption rule and the 3-second gap are tested with throwaway accounts in the preview.

### [x] Quest 81: Listener comforts (waiting for Salem's answer on "other views")
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/radio-ui.tsx`, `UnionRadioView.tsx`, `lib/radio-engine.ts` (Media Session, reminders).
- **Done (13.053):** keeps playing in other views and with the hub closed (mini bar), lock-screen/headphone controls, reminders that switch
  you to the channel at air time.
- **Ideas:** keep playing while the member moves to other center views (MemeBox, UmiMatch, Stores…) or closes the uHub window; lock-screen and
  headphone controls on phones (Media Session); a small "now live" notice when a scheduled episode starts. Salem approves each one first.

### [x] Quest 82: LAST UnionRadio quest: remove every legacy entry (Salem, 2026-12-14)
- **Done (README 22.011, 2026-12-16):** the legacy rows, files, filters, badge, seed script and `legacy` columns are gone (a start-up step removes them from any database that still has them). A search for the legacy mark finds nothing in the code.
- **Code it touches (13.058):** `local-preview/seed-legacy-unionradio.cjs`, `legacy` rows + filters in `unionradio.ts`, `UnionRadioView.tsx` (legacy badge), legacy WAVs in the preview volume.
- Delete all `legacy` rows and their files from the preview (and from any other development copy), and confirm production never had them.
- **Done when:** a search for the legacy mark and the legacy file names finds nothing anywhere.

~~Quest 88 was here.~~ Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16).

## Part 4: Security (last, by Salem's choice)

**13.058 (Salem DD + FF):** Quest 121 (the 2026-12-15 security audit) sits right under Quest 51; the new **Accessibility** category
(Quest 120) is in the top 10, after Quest 52. **Every quest now has a "Code it touches" line** (Salem T).

**2026-12-16 (Salem):** Quests 51, 134, 86, 49, 27 and 36 moved to Part 8, Secondary Optional Quests (they need Salem on the server
or in an account). Security now starts with Quest 121 and ends with Quest 150.

~~Quest 51 was here.~~ Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16).

### [~] Quest 121: Security audit of 2026-12-15: the findings, fixed in one go (security, top 3; Salem DD, 13.058)
- **22.005 (2026-12-16):** log-in and sign-up logs no longer carry the typed username (#7). Token version (#4) was done in V3.06 (21.002). **Still open (VPS, Salem):** HSTS at nginx, and turning the CSP on for real after reading its reports.
- **13.059:** done: #1 (bodies 1 MB), #2 (= Quest 29), #3 (headers + CSP in **report-only** mode; HSTS at nginx still to do), #5 (= Quests 34/74/113), #6 (World Feed cookie `secure` in production). Still open: #3 turning the CSP on for real after reading the reports, HSTS, #4 (token version), #7.
- **Code it touches (13.058):** `uhub-api/server/index.ts`, `auth.ts`, `social-posts.ts`, `site-pages.tsx` / `SitePageModal.tsx`, every upload route, nginx config.
- **How the audit was done:** every write route (POST/PUT/DELETE) in `uhub-api/server/` was listed and checked for a login check, plus the
  cookie, body-size, header and upload settings. Only read-only checks; nothing was changed. Details that would help an attacker are kept
  short on purpose (the repo is public).
- **Good already:** every write route asks for a login (`requireAuth` / `authenticate`, admin routes `...admin`); the login cookie is
  `httpOnly` + `sameSite: strict` (+ `secure` in production); passwords are bcrypt hashes; bans are checked on every request and socket;
  `/data` serves picture folders only; the three databases tracked in git hold **no member rows** (checked: 0 users); site pages are cleaned
  before they are shown (`sanitizeSitePageHtml`); umiMail is plain text and limited to 50 sent per day.
- **To fix (each small; test in the preview, then push):**
  1. **Body size:** `express.json` / `urlencoded` accept up to `50gb` (`index.ts`). A single request can fill the memory. Set about 1 MB
     (uploads are streamed separately and don't need it).
  2. **No login limits:** unlimited password guesses (`auth.ts`). = Quest 29 (lockout + rate limits), do it here.
  3. **No security headers:** no Content-Security-Policy, `X-Content-Type-Options: nosniff`, `X-Frame-Options`/`frame-ancestors`,
     `Referrer-Policy`; Express still says `X-Powered-By`. Add them (helmet or by hand) in `index.ts` and HSTS at nginx. Test that the
     WordPress page, Leaflet maps and audio still work (CSP is the risky one; start in report-only mode).
  4. **Login tokens last 7 days and can't be taken back:** a stolen token works until it expires. Add a per-member "token version" that a
     password change, PermaBan or "log out everywhere" raises (ties in with Quest 87).
  5. **Uploads are checked by file name ending only** in some routes (`index.ts` `/api/uploads`): also check the first bytes (the real file
     type) and never serve uploads as HTML. = Quests 34 / 74 / 113.
  6. **The World Feed visitor cookie** (`social-posts.ts`) is never marked `secure` behind the proxy (`req.secure` is false there). Use the
     same production rule as the login cookie.
  7. **Logs carry usernames on every login/sign-up try** (`[LOGIN] … attempting`): fine for now, but keep passwords out (checked: they are)
     and shorten what is kept (Quest 54).
  8. Already their own quests: Socket.IO origins (35), Pantry API write routes (37), old PHP login (38), keys in files (70), every member
     reaches only their own data (71), firewall (36).
- **Done when:** 1–6 are fixed and tested, and the API tests still pass.

### [x] Quest 52: Find and close every opening like `/data` (security; added 2026-12-12)
- **Done (README 22.004 + 22.006, 2026-12-16):** every served folder and public route was listed and checked; the API itself now refuses private file names (databases, backups, `.env`, logs, archives) under `/data` and `/api/uploads` (`server/private-paths.ts`), and Apache refuses the same names plus `.php` in theme/upload folders. A test downloads each kind and gets 404. VPS step: rebuild so the new Apache file applies.
- **Code it touches (13.058):** `uhub-api/server/index.ts` (every `express.static`), Apache `.htaccess`/vhost, nginx config, `Dockerfile`s, `docker-compose*.yml`.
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

### Accessibility (security top 10; Salem FF, 2026-12-15, 13.058)

Salem asked for an accessibility category near the top of security: a site that people with low vision, colour blindness, or only a keyboard
or a screen reader can't use locks members out just like a bug would.

~~Quest 134 was here.~~ Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16).

### [x] Quest 135: Which recordings from other phones and computers should UnionRadio#15 / unionTV#15 accept? (security; Salem C, 2026-12-15, 13.060; "nowish if not soon")
- **Done (README 22.012, 2026-12-16):** accepted now: .mp3 .m4a .aac .wav .ogg .opus .webm .flac .aif/.aiff .caf .amr .3gp/.3g2 .wma .mp4 .mov (sound) and .mp4 .mov .m4v .webm .mkv .3gp (video). Each file's first bytes must match its ending, and ffmpeg still re-makes every file. **Salem:** try one real file from an iPhone and an Android phone in the preview.
- **Code it touches:** `RADIO_EXTENSIONS` in `uhub-api/server/unionradio.ts` (today: .mp3 .m4a .aac .wav .ogg .opus .webm .mp4 .mov), the
  ffmpeg steps there (every recording becomes `.m4a`, every video MP4), `media-sanitizer.ts`, the form's `accept=` list in `UnionRadioView.tsx`,
  `tests/upload-inventory.test.mjs`.
- **Why:** 13.059 fixed browser recordings (WebM/Opus → `.m4a`). Members will also upload files made by their own devices' recorder apps.
- **Candidates to look at:** iPhone Voice Memos (`.m4a`, sometimes Apple Lossless inside), iPhone/iPad video (`.mov` with HEVC/H.265),
  iOS `.caf`; Android recorders (`.m4a`, `.3gp` / `.amr`, `.ogg` / `.opus`); Samsung Voice Recorder (`.m4a`); Windows Voice Recorder
  (`.m4a`, older `.wma`); Mac (`.aiff`, `.m4a`, `.mov`); `.flac`; `.mkv` video.
- **Rules:** a new type is accepted only if ffmpeg can turn it into `.m4a` / MP4 in the container, the file's first bytes are checked (not just
  the name ending), and the original is never served as-is. Test each with a real file from that device in the preview.
- **Done when:** the list is decided with Salem, each accepted type converts and plays on desktop + phone, and refused types get a clear
  message naming what is allowed.

### [~] Quest 120: Accessibility check and fixes for the whole uHub (Salem FF, 13.058)
- **22.017 (2026-12-16):** names for the colour, Close and picture-arrow buttons, hidden dead arrows, carousels and the header ticker stop moving when less motion is asked for, the Traffic button says when alerts are open. **Still to do:** windows made by hand (Site settings and others) don't keep Tab inside or close on Escape (new Quest 151); a contrast check and a real screen-reader walk-through need a person.
- **13.059 (part):** visible focus ring on every button/link (`:focus-visible`), less motion for people who ask their system for it (`prefers-reduced-motion`), labels on the new switches and the camera buttons. Still to do: a full keyboard + screen-reader pass of every window.
- **Code it touches (13.058):** all of `includes/uhub/src/**` (buttons in `components/ui/`, `features/custom-buttons/CustomButtonGrid.tsx`,
  `features/unionradio/*`, popups via `lib/uhub-portal.ts`), `index.css`; front-page.php (protected: only report, ask Salem).
- **Check (with a screen reader such as NVDA, the keyboard only, and the browser's accessibility checker):**
  1. Every button has a name a screen reader can say (emoji-only buttons like List/Tile already have hidden labels since 13.058; check the
     10,000 buttons, the radio controls, the gear/umiMail icon, the thumbs).
  2. Everything works with Tab / Enter / Escape; focus is visible; a window traps focus while open and gives it back when closed.
  3. Contrast: text at least 4.5 : 1 (grey on black, orange on gold, the shimmer tab).
  4. Nothing is shown by colour alone (red dot = unread also has text for screen readers; live/hidden states).
  5. Motion: the ticker, U pulse, shimmer and carousels stop when the visitor's system asks for less motion (`prefers-reduced-motion`).
  6. Audio never starts by itself (already true: unmute is a click); captions or a transcript option later for talks.
  7. Zoom to 200 % and phone width: nothing cut off.
- **Done when:** a list of findings is reported to Salem, the approved fixes are in, and a keyboard-only + screen-reader walk-through passes.

### [ ] Quest 151: Windows made by hand keep Tab inside and close on Escape (accessibility; found 2026-12-16 during Quest 120, README 22.017)
- **Code it touches:** hand-made fixed-overlay windows such as `SiteSettingsPanel.tsx`, `StoreAdminPanel.tsx`, the Traffic window, and others not built on `components/ui/dialog`.
- **Why:** the ready-made dialogs already trap focus and close on Escape; these hand-made ones don't, so a keyboard user can Tab behind them and can't close them with Escape.
- **Plan:** one small shared helper (trap focus, Escape closes, focus goes back to the button that opened it) used by every such window.
- **Done when:** each window passes a keyboard-only check.

### [x] Quest 70: No keys or passwords left where anyone can read them (security; Salem, 2026-12-13)
- **Done (README 22.008, 2026-12-16):** `uhub-api/scripts/secret-scan.mjs` checks every tracked file and the whole history (also on GitHub for every push); 0 live keys found. The preview's JWT secret moved into a git-ignored `.env` that `launch.ps1` writes. **One thing for Salem:** a 2025 commit has the database passwords that tutorials use as defaults; make sure production never uses them (end question).
- **Code it touches (13.058):** `.env*` files, `docker-compose*.yml`, `includes/*.php`, `db.Conn.Ver01.php` (private), git history (`git log -p`), `uhub-api/server/auth-middleware.ts`.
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

### [x] Quest 71: Every member can only reach their own data ("row-level security"; security; Salem, 2026-12-13)
- **Done (README 22.004, 2026-12-16):** every route file was read for owner checks; the gaps found (restoring a product WooCommerce deleted, trashed products in the all-stores list, broadcast and episode answers showing who is behind an anonymous show) are fixed and tested.
- **Code it touches (13.058):** Every route file in `uhub-api/server/` (owner checks: `user_id === req.user.id`), especially `umimail.ts`, `friends.ts`, `umimatch.ts`, `unionradio.ts`, `products.ts`, `memes.ts`, `user-photos.ts`.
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

### [x] Quest 74: MemeBox uploads: check the cleaning ("sanitization") end to end (security; Salem, 2026-12-13)
- **13.059:** checked end to end in the preview: a fake PNG and a 16 MB picture are refused, a real PNG is stored and re-saved; pictures 15 MB, member videos 2 GB (user 3 keeps 50 GB). (done in the preview, README 13.059; live after Salem's push)
- **Code it touches (13.058):** `uhub-api/server/memes.ts` (`parseMemeUpload`), `sanitize-html` use, `media-upload`/`picture-assets.ts`, ffmpeg conversion.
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

### [x] Quest 75: More alerts, and choose where they are sent (security; Salem, 2026-12-13)
- **Built (README 22.014, 2026-12-16):** Admin Hub → Site settings → **Page 4: Alerts**: 8 alerts (site checks on; failed log-ins, disk, memory, backup age, server errors, report jump, MemeBox queue off until Salem switches them on), each with its own limit and "admin address" / "list" choice, up to 10 addresses, quiet hours and a daily cap per problem. **Waiting on Salem:** which alerts to switch on and the addresses; WordPress must be able to send mail first (Quest 73).
- **Code it touches (13.058):** `uhub-api/server/monitor-extras.ts` (alerts), `astra-child/inc/uminion-traffic.php` `alert-mail` (protected), `features/hub/HealthPages.tsx`.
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

~~Quest 86 was here.~~ Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16).

### ~~Quest 53: Move the databases into their own never-served folder~~ (moved to Part 7, Optional Extras, by Salem L, 2026-12-15, V3.06)

### [x] Quest 60: Stop tracking the two repo-folder databases, after a VPS backup (security, top 5; added 2026-12-12)
- **Done in V3.06 (README 21.025). VPS: README 21.023 step 2b before the deploy.**
- **Code it touches (13.058):** `uhub-api/data/database.sqlite`, `uhub-api/seed/database.sqlite`, `pantry-api/data/database.sqlite` (tracked in git), `.gitignore`.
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

### [x] Quest 28: Save signup email and phone (security, next to the database quests; 1-H; moved here by Salem 2026-12-13)
- **Done in V3.06 (README 21.004): sign-up saves email and phone; Settings → Account security changes them.**
- **Code it touches (13.058):** `uhub-api/server/auth.ts` (signup), `init-data.cjs` (`users.phone_number`, email), sign-up form in `includes/uhub/src/App.tsx`/auth components.
[AuthModal.tsx](includes/uhub/src/features/auth/AuthModal.tsx) sends `email` and `phoneNumber`, but `/api/auth/signup` ignores them, so members who
signed up gave them and they were never stored. Save them (new columns via `init-data.cjs`), validate them, and keep them private (never in any public
API answer; Quest 52 checks). Also fix: AuthModal shows "An error occurred." because it reads `data.message` while the API returns `{ error }`.
- **Note:** members who already signed up can't be fixed afterwards (the values were never kept); ask them to add email/phone in Settings later.
- **Privacy policy (Quest 63):** add email and phone to "what members give us".
- **13.047 correction:** a 13.046 comment in `init-data.cjs` said sign-up writes `users.phone_number`; it does not (comment fixed). Sign-up still keeps only username
  and password; only deleting an account touches that column. **What the old code asked for:** the uHub sign-up window shows Email and Phone,
  neither required; the old PHP sign-up on the front page asked for username, password and email (an email field, not marked required) and
  stored the email. Salem wants at least one of email or phone required from now on (Quest 87).

### [x] Quest 87: Settings: change password, change or add phone and email (security; Salem II, 2026-12-14)
- **Done (README 22.013, 2026-12-16):** sign-up needs an email or a phone (server and form), the nudge shows in Settings → Account security only for members with neither, and the test proves no other member can read them.
- **V3.06 (README 21.004):** change password (asks for the current one), change or add email and phone, and "Log out everywhere" are built in Settings → Account security. **Still open:** the nudge for members with neither, and making one of them required at sign-up (both are optional today).
- **Code it touches (13.058):** `uhub-api/server/auth.ts` (new routes), `includes/uhub/src/features/profile/MainUhubFeatureV001ForSettingsView.tsx`.
- **Add to the uHub Settings:** change password (asks for the current one), add or change email, add or change phone. Each saved privately
  (never in a public answer, Quest 52) and checked (format; later a confirm code by email/SMS once Quest 73 sends mail).
- **Nudge:** members with no email and no phone see placeholder text in those boxes asking them to add one ("Add an email or phone so you can
  get back in if you forget your password").
- **Sign-up:** require at least one of email or phone (Salem); goes with Quest 28.
- **Done when:** all three changes work for a throwaway account in the preview, the nudge shows only for members missing both, and a test
  proves no other member can read them.

### [x] Quest 29: Login lockout and rate limits (security, with Quest 28; 1-T; Salem's rules added 2026-12-13)
- **13.059:** 5 wrong passwords → that username and that connection are locked for 3 hours; sign-ups 10 per connection in 30 days, 20 ever (`auth.ts`, tables `LoginAttempts`, `SignupsByAddress`). (done in the preview, README 13.059; live after Salem's push)
- **Code it touches (13.058):** `uhub-api/server/auth.ts` (login/signup), a new limiter module, `index.ts`; front-page.php legacy login (protected).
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

### [x] Quest 21: Stop committing `node_modules` (1-DD, 1-I)
- **Database part done in V3.06 (README 21.025).**
- **Code it touches (13.058):** `.gitignore`, tracked DBs (Quest 60).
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

~~Quest 49 was here.~~ Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16).

### [x] Quest 55: Compress and secure every API answer (security; added 2026-12-12, item I of the final lag batch)
- **Done (README 22.004 + 22.007, 2026-12-16):** JSON answers of 1 KB or more are squeezed (br or gzip; `server/compress-answers.ts`); log-in, account and webhook answers and answers that set cookies are never squeezed (BREACH). Every route file was read for who may call it and what it returns; the fixes are in 22.004.
- **Code it touches (13.058):** `uhub-api/server/index.ts` (`compression`, security headers), nginx gzip.
- **What (Salem):** "add it as a quest to tackle on sometime during security so we can also secure any API during that time aswell."
- **Compression** means the server squeezes its answers before sending (gzip or brotli) and the browser unpacks them. Text answers such as JSON
  shrink about 5–8 times. The pantry list already does this since 13.024 (1.6 MB → 211 KB, [apache-pantry-proxy.conf](apache-pantry-proxy.conf)).
- **Plan:** turn on compression for all JSON, HTML, CSS and JS (Express `compression` or Apache `mod_deflate`, or nginx gzip/brotli in Quest 5); not
  for pictures/videos, which are already compressed. While going through every API route, also check each one: who may call it, what it returns
  (nothing private in public answers), size limits and rate limits (ties in with Quests 29, 37 and 52).
- **Watch out:** compression and secret tokens in the same answer can leak (BREACH); keep tokens out of compressed public answers.
- **Done when:** every text answer is compressed and every API route has been reviewed.

~~Quest 26 was here.~~ Moved to Part 7 (Optional Extras) by Salem, 2026-12-16.

~~Quest 27 was here.~~ Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16).

### [x] Quest 30: Make chat "anonymous" actually anonymous (1-U)
- **Done (README 22.003, 2026-12-16):** anonymous chat posts, room bans, episodes, shows and feed answers no longer carry the account; tested in `security-sweep.test.mjs`. ~~**Still open (Salem):** the chat's "Users Online" list still shows usernames.~~ Settled in Quest 149 (README 22.025).
- **Code it touches (13.058):** `uhub-api/server/chat.ts` (anonymous names), chat UI.
In [chat.ts](uhub-api/server/chat.ts), when a logged-in user posts anonymously, the message is stored and shown as `Anonymous_<userId>`.

### [x] Quest 149: The chat's "Users Online" list shows real usernames (security; found 2026-12-16 while doing Quest 30, README 22.003)
- **Done (README 22.025, 2026-12-16, Salem's choice):** "if someone clicks that they want to post anonymously; they should be removed from that list".
  A member with "Post Anonymously?" on, and every logged-out visitor, is left out of Users Online, and the list ends with a running count,
  **"Anonymous Ppl: N"**, for that room. Tested in `minipatch-36001.test.mjs`.
- **Code it touches:** `uhub-api/server/chat.ts` (`sendRoomPeople`, `chatAnonymous`, event `updateAnonymousCount`), the Users Online list in
  `MainUhubFeatureV001ForChatModal.tsx`.
- ~~**Choice (Salem):** keep it, or show "A member" for anyone who has posted anonymously in that room (or for everyone).~~ (settled, above)

### [x] Quest 31: UmiMatch messaging requires a match (1-V)
- **Code it touches (13.058):** `uhub-api/server/umimatch.ts`.
- **Done in Quest 62 (13.040, Salem moved UmiMatch ahead of security):** reading and sending messages both need a mutual like.
`POST /api/umimatch/messages/:userId` in [umimatch.ts](uhub-api/server/umimatch.ts) doesn't check for a mutual like, contrary to [umimatch-goal.md](umimatch-goal.md).

### [x] Quest 32: UmiMatch map exposes exact locations (1-W)
- **Code it touches (13.058):** `uhub-api/server/umimatch.ts`, `features/umimatch/UmiMatchLocationMap.tsx`.
- **Done in Quest 62 (13.040):** exact spots are never stored (rounded to ~1.7 miles); the map shows one circle per city with a count.
`/api/umimatch/all-markers` returns the exact lat/lng of every enrolled user to any logged-in user. Round or blur them, or show approximate areas only.

### [x] Quest 33: UmiMatch Discover ignores distance and preferences (1-X)
- **Code it touches (13.058):** `uhub-api/server/umimatch.ts` (Discover).
- **Done in Quest 62 (13.040):** mutual gender / interested-in and both people's distance are applied.
`/api/umimatch/discover` never applies `max_distance`, `gender` or `interested_in`.

### [x] Quest 34: Product uploads: safe filenames and sanitizer (1-Y)
- **13.059:** product, badge, banner and store pictures go through `safe-picture.ts` (random safe names, JPG/PNG/GIF/WebP only, re-saved by sharp, 15 MB). (done in the preview, README 13.059; live after Salem's push)
- **Code it touches (13.058):** `uhub-api/server/products.ts` (file names, sanitizer), `media-upload` helpers.
[products.ts](uhub-api/server/products.ts) saves files as `${Date.now()}-${originalName}` and skips [media-sanitizer.ts](uhub-api/server/media-sanitizer.ts). The same applies to `/api/upload` and the UmiMatch image uploads.
- **UmiMatch part done in Quest 62 (13.040):** photos are checked to really be pictures and get safe names. Products and `/api/upload` are still open.

### [x] Quest 35: Restrict Socket.IO origins (1-Z)
- **13.059:** Socket.IO accepts only uminion.com / www (+ the preview address outside production, `UMINION_ALLOWED_ORIGINS`); a foreign site gets refused (tested). (done in the preview, README 13.059; live after Salem's push)
- **Code it touches (13.058):** `uhub-api/server/index.ts` (Socket.IO `cors.origin`).
In production Socket.IO accepts connections from any website (`origin: true`). Allow only `https://uminion.com`.

### [x] Quest 37: Pantry API write routes need auth
- **13.059:** adding a pantry needs log-in, changing/deleting needs a high-high admin; pantry-api asks uhub-api `/api/auth/me` who you are (tested: guest 401, member 403). (done in the preview, README 13.059; live after Salem's push)
- **Code it touches (13.058):** `pantry-api/server/index.ts` (write routes), `includes/pantry-finder` admin forms.
`POST`, `PUT` and `DELETE /api/pantries` in [pantry-api/server/index.ts](pantry-api/server/index.ts) accept requests from anyone.

### [x] Quest 38: Legacy PHP login: SQL injection and plaintext passwords
- **Done in V3.06 (README 21.013 + 21.015): the legacy PHP login was removed from front-page.php and Apache refuses the old /includes/*.php scripts.**
- **Code it touches (13.058):** front-page.php legacy login (protected), `includes/logout.php`, private `includes/*.php` on the VPS, MySQL `uminiondb` user table.
- **13.056 (Salem KK): the old Logout link.** front-page.php's old dropdown "Logout" link (~line 3733) is commented out (Salem's OK);
  `includes/logout.php` is KEPT (commented out since 13.055, answers 410) until this quest looks at it. Production mounts
  `/root/private-includes` over `includes/`, so the live logout.php may differ: check it there first. Salem's wish: keep log in, sign up and
  log out together in one place (today the uHub does all three through uhub-api `auth.ts`; the legacy PHP login is separate).
[front-page.php](wp-content/themes/astra-child/front-page.php) lines ~10–60 put `$_POST` values directly into SQL and compare plaintext passwords. Use prepared statements and `password_hash`, or retire this legacy login. Related: the `session_start()` note in Quest 11.

### [x] Quest 63: Privacy policy: tell members what we store, in their browser and on our server (Salem, 2026-12-12; near the end of security)
- **Done (README 22.016, 2026-12-16):** the privacy page now lists everything kept in the browser and every other site the browser contacts, and it is linked from Sign up and Settings → Account security. A check by someone qualified is still Salem's call.
- **V3.06 (README 21.017, 21.027):** `app-web/privacy-policy.html` is written from the code: what is collected, why, who sees it, how long it is kept (incl. the 30-day erase of deleted accounts), "not for children under 13", and contact by UmiMail or storytellingsalem@outlook.com. **Still open:** the browser-storage list and the other sites the browser contacts (facts below), a link in the uHub footer, and a check by someone qualified.
- **Code it touches (13.058):** New page via `features/hub/site-pages.tsx` / `SitePageModal.tsx`, footer links, cookie/localStorage list (`lib/*`, `hooks/useAuth.tsx`).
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
- **13.056 (Salem LL): what the site measures (analytics), checked in the code 2026-12-14. Add all of it to the notice:**
  - **"I'm here" every 30 s** (`POST /api/unionradio/presence`): a random number for the open tab (not the account), the UnionRadio channel
    and episode it plays. Kept in the server's memory only, 75 seconds. Used for "on the site now" and the airing counts below.
  - **Who heard each airing** (logs.sqlite `radio_audience`, kept 400 days): counts only (listeners at start / peak / end, people on the site);
    the airing's own episode, broadcast and host account are on the row, listeners are not.
  - **UnionRadio events** (logs.sqlite `radio_events`, 7 days; refused uploads 90 days): uploads, refusals, play problems, with the member's
    account number when signed in.
  - **Request timing** (logs.sqlite `requests`, 7 days; daily/monthly totals kept): the route, status and time taken, and only "member" or
    "guest", never the internet address or what was sent. **Errors** 90 days.
  - **Browser health** (`lib/site-monitor.ts` → `/api/monitor/beacon`, every 60 s): page errors and loading times, a random tab number and the
    device type.
  - **MemeBox views** per post per day (counts only, `MemeBoxPostViews`); **episode plays** (counts, `UserBroadcastEpisodePlays`, no account).
  - **WordPress visit counts** (`astra-child/inc/uminion-traffic.php`, counts only) and the web servers' own logs (internet addresses, Quest 54).
  - **Kept after deleting (13.056):** deleted episodes, chat messages, World Feed posts and comments are moved into `DeletedContent` (with their
    votes, favorites and comments) so an admin can undo a deletion; members no longer see them.
  - **In the browser (localStorage, never sent):** episodes you listened to (so your thumbs open, up to 500), List/Tile choice, the 1-hour
    "UnionRadio rests" after pressing Broadcast, the sound on/off choice, `uHubAutoLaunch`.
  - **Account settings:** "show UnionRadio at the top while live" (`users.unionradio_takeover`, on by default).
  - **Draft wording (for Salem; have it checked):** "To keep uminion.com running and to show how many people listen, we count visits, page
    loading times and errors, and every open page sends a short "I'm here" note (a random number, not your account) every 30 seconds while
    it is open. We keep counts, not who you are: request logs 7 days, errors 90 days, listener counts per airing about a year. We do not use
    Google Analytics, advertising trackers or social-media pixels. When something is deleted by votes or by an admin, a copy is kept for the
    admins so a mistake can be undone."
- **Salem decides (approve / disapprove each):**
  1. How long deleted-account copies are kept (today: forever).
  2. Move the outside pictures (GitHub, cdnjs, Wikimedia, 1000logos) onto our own server, so visitors' browsers stop contacting those sites.
  3. A cookie notice: only sign-in, cart and visitor-count cookies are used; whether a notice is needed depends on where visitors live (ask a lawyer).
  4. A minimum age for the whole site (UmiMatch is already 18+).
  5. A contact address for privacy questions and for "send me / delete my data" requests, and how those are handled.
  6. Where it lives: a new "Privacy Policy" page next to the existing "Terms of Use & Service" page (Button 9999), linked from both sites.
- **Done when:** Salem approved the text, it's published and linked, and the decisions above are written into README section 13.

### [x] Quest 113: Audit every upload for the "upload handler swallowed the upload" failure (Salem B, 2026-12-14, 13.055)
- **13.059:** `uhub-api/tests/upload-inventory.test.mjs` lists all 14 routes that take files and fails when a new one is not on the list. (done in the preview, README 13.059; live after Salem's push)
- **Code it touches (13.058):** Every upload route: `uhub-api/server/streamed-uploads.ts`, `index.ts`, `memes.ts`, `products.ts`, `user-photos.ts`, `unionradio.ts`, `broadcasts.ts`, `umimatch.ts`, `site-settings.ts` (banners), `BroadcastEditor.tsx` uploads.
- **What happened (13.053):** `index.ts`'s general request reader read the body of the UnionRadio upload before the route's own streamed
  reader (`createMediaUpload` / busboy) could, so the upload hung. 13.054 added `STREAMED_UPLOAD_PATHS` (`uhub-api/server/streamed-uploads.ts`)
  and `streamed-uploads.test.mjs`, which only checks the routes on that list.
- **Do:** list every route that takes a file (uhub-api: MemeBox, profile/cover pictures, photo library, broadcasts/episodes/talks, UmiMatch
  photos + voice notes, reaction emojis, store carousels, Million-Pixel; pantry-api; WordPress/PHP forms) and for each one check: which reader
  reads the body first, the size limit, what happens on a cut-off upload (temp file removed, clear error, no hang), and that a test uploads a
  real file through it. Make the test find upload routes by itself (search for `createMediaUpload`/`multer`/busboy) so a new route can't be missed.
- **Done when:** every upload route is on the list or proven not streamed, each has a passing real-file test, and README section 13 lists them.

### [x] Quest 114: Delete the commented-out old code once it is proven unused (Salem F, 2026-12-14, 13.055)
- **Done (README 22.010, 2026-12-16):** every "OUT OF DATE, COMMENTED OUT … To be DELETED" block and file is deleted (24 `includes/*.php`, `UnionRadioPlayer.tsx`, `RadioMiniBar.tsx`, the old Create Broadcast view, the seed script, old routes). Kept on purpose: the UnionPolitic candidate blocks (Part 6) and the hub's Filter-button marker a test checks.
- **Mostly done in V3.06 (README 21.013, 21.016): the commented-out UnionRadio and legacy blocks in front-page.php were removed.**
- **Code it touches (13.058):** Every `OUT OF DATE, COMMENTED OUT` block: `includes/*.php`, `radio-engine.ts`, `UnionRadioView.tsx`, `broadcasts.ts`, `index.css`, hub file, `UnionPoliticCandidates.tsx`, `UnionRadioPlayer.tsx`; front-page.php (protected).
- **What:** 13.054 and 13.055 commented out (did not delete) the old front-page UnionRadio, its play-guard, `UnionRadioPlayer.tsx`, old routes
  (radio reports, guest World Feed votes, episode up/down votes, `UnionRadioReports`), and all 24 old `includes/*.php` files. Each is marked
  "OUT OF DATE, COMMENTED OUT (README 13.05x) … To be DELETED before the push". Kept only so testing can show nothing depends on it.
- **Do:** after Salem's checks in the preview AND in production, search for that marker and delete each block/file (front-page.php only with
  Salem's OK: it is a protected file). The `includes/` files: production mounts `/root/private-includes` over `includes/`, so check what the
  live copies are before deleting anything there (never touch `/root/private-includes` without Salem).
- **Done when:** the marker is gone from the repo, the build + all tests pass, and the page loads with no 404s for the removed files.
- **13.056 (Salem CC): order for the 24 `includes/*.php` files:** Salem pushes them ONCE as they are now (commented out, answering 410), checks
  production, and only then deletes them in a later push. Same for `RadioMiniBar.tsx` and the 13.056 commented-out blocks (App.tsx mini bar,
  the old Create Broadcast view in the hub).

### [ ] Quest 150: Old default database passwords in the git history (security; found 2026-12-16 by the Quest 70 history scan, README 22.008; moved here, right before the firewall quest, by Salem 2026-12-16)
- **Code it touches:** none in the code today; the VPS database users (README sections 14–15).
- **In plain words (for Salem):** an old 2025 version of `docker-compose.yml`, still readable in GitHub's history, has sample database passwords (the
  kind tutorials use). This quest only checks that the live database does not use any of them. Claude walks through it with Salem.
- **Why:** a 2025 commit of `docker-compose.yml` holds database passwords that tutorials use as defaults. The repo is public, so anything in its history is readable forever.
- **Do:** Claude gives one command for the VPS that answers only yes or no per old password (it never prints a password); if one is in use, change
  it in the order of README section 14 ("Credential rotation dependencies").
- **Done when:** Salem confirms none of those passwords is in use anywhere.

~~Quest 36 was here.~~ Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16).

---

## Part 5: Apps for Apple and Android (after security, before the optional extras)

Added by Salem on 2026-12-14 (13.057, Salem M): turning the site into an app is its own category, after Part 4 (Security) and before the
optional extras. ~~Quest 118 at the top of the optional extras~~ (out of date, 13.056 → moved here in 13.057).

~~Quest 118 was here.~~ Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16).

---

## Part 6: unionDrive#16 & UnionPolitic#19 (after the apps, before the optional extras; Salem J, 2026-12-15, 13.058; renamed 13.059, Salem BB) <!-- was "Part 6: UnionPolitic#19" until 13.059 -->

**Ship-wheel button note (Salem BB, 13.059; slot 6, a placeholder today):** a **bronze / copper / gold ship wheel on a bright white background**. Clicked, it becomes a **red government building on blue fire** (UnionPolitic#19); clicked again it goes back to the wheel (unionDrive#16). Comes with a font upgrade for the button label. Not built yet.

### [ ] Quest 122: "Running for Office" becomes UnionPolitic#19, its own 10,000-buttons button (Salem J, 13.058)
- **Code it touches (13.058):** `includes/uhub/src/features/hub/UnionPoliticCandidates.tsx` (filter, "No candidate cards" text and empty
  boxes commented out in 13.058: bring them back here), the Food Pantry window that holds it today (`includes/pantry-finder`, `the-food-pantry-feature`),
  `features/custom-buttons/custom-button-pages.ts` + `runCustomButton` (new button #19), `BroadcastView.tsx` (centre view), server: candidate
  routes + a new table in `init-data.cjs` / `db-types.ts` (run `node scripts/schema-list.cjs`).
- **What:** move "Running for Office" out of the Food Pantry into its own button and centre view; a sign-up map like the pantry map (members
  put themselves on the map as candidates for an office, with their area); bring back the filter (office / place), the "no cards" text and the boxes.
- **Watch out:** candidate locations rounded like UmiMatch (Quest 32); reports + removal for fake candidates; lazy-load the map (`dist/chunks/`).
- **Done when:** UnionPolitic#19 opens from its button, members can sign up and appear on the map, filters work, and the pantry no longer holds it.

---

## Part 7: Optional Extras (after security, the apps and UnionPolitic#19; look into, nothing has to be done now) <!-- was Part 5 until 13.057, Part 6 until 13.058 -->

Added by Salem on 2026-12-12. These are "second or third look" quests: read up, decide, and only then change anything.

### [ ] Quest 26: Admin roles granted by username → move to the VPS env / database (optional; 1-E; moved here by Salem, 2026-12-16)
- **Why it moved here (Salem, 2026-12-16):** "skip 26. Put 26 with optionals." Salem holds all these admin names and more, so the usernames are fine
  as they are: an optional tidy-up for some day, not a flaw (Salem: "Stop bringing it up or seeing it as a big flaw").
- **Code it touches (13.058):** `uhub-api/server/auth.ts` / `auth-middleware.ts` (admin flags), `users.is_high_*` columns.
- **What:** [auth.ts:61](uhub-api/server/auth.ts#L61) makes `uAdmin`, `uminion`, `uminionunion` and `uSalem` top admins, and `uStorytellingSalem` second-tier admin, purely by the name chosen at signup. Signup adds a `u`, so registering "Salem", "minion" or "Admin" would claim the role if that name were free (all of them are Salem's).
- **Plan (Salem):** hide the list in the VPS env. Even better, stop granting roles at signup and set them only in the database.
- ~~**Immediate check:** confirm all five names are already registered in production.~~ (settled, 2026-12-16: they are all Salem's)

### V3.06 optional quests (added 2026-12-15 while building V3.06, README 21.024). Each says what brought it up.
### [ ] Quest 53: Move the databases into their own never-served folder in the volume (optional; added 2026-12-12; moved here by Salem L, 2026-12-15)
- **V3.06 note (README 21.025): not moved yet; /data serves only picture folders and Apache refuses .sqlite files.**
- **Why it moved here (Salem L, 2026-12-15):** the move touches about 9 places and the web already can't reach the files, so Salem said:
  "if itll cause issues now then just add it as a quest to address in optional quest".
- **Code it touches (13.058):** `uhub-api/server/db.ts` / `monitor-db.ts` (paths), `DATA_DIRECTORY` layout, `docker-compose.yml`, `index.ts` `/data`.
- **What:** today the three uHub SQLite files sit in the same `DATA_DIRECTORY` folder as the picture folders. Move them into their own subfolder
  (for example `DATA_DIRECTORY/db/`) that no web route points at, so pictures and databases never share a served folder. Backups
  (`DATA_DIRECTORY/backups/`) also stay outside anything served, and later go off the server (Quest 20).
- **Careful:** back up first; move with the API stopped; update `db.ts`, `meme-db.ts`, `init-data.cjs`, the sqlite-web services and README sections 4, 14 and 15;
  test in the preview first. Never `down -v` (README 13.000 warning #3).
- **Done when:** the databases live in their own folder in production, the site works, and no web route can reach them.

### [ ] Quest 137: ⭐ TOP optional: rotate every key and password after the V3.06 deploy (Salem EE, 2026-12-15)
- **What brought it up:** Salem EE asked for the key-rotation list as the top optional quest. Some old values (Chatroom 3 password, placeholder secrets) are in public git history.
- **What:** the table in README 21.024 lists each key and password, where it lives and how to change it. **Done when:** every row is changed once and noted (without values) in README section 21.

### [ ] Quest 138: Stripe Connect: send sellers their released money automatically (Salem C/I, 2026-12-15)
- **What brought it up:** Salem's escrow answers. Today user id 1 releases a sale's 97% to the seller account in the uHub, then sends the money to the seller by hand and records "Payout sent" (README 21.026).
- **What:** let Stripe send it after the release, with Stripe checking each seller's identity. Needs a Stripe Connect account and sellers to sign up with Stripe. Never retried automatically (Salem HH).

### [x] Quest 139: Remind sellers who haven't shipped, and tell user 1 about slow shippers (Salem, 2026-12-15)
- **What brought it up:** Salem asked for tracking of whether sellers ship and how long it takes them (README 21.028). The Store sales page shows it; nothing reminds anyone yet.
- **What:** after a set number of days (Salem picks), umiMail the seller a reminder and list the sale for user 1. Later maybe a "deny and refund" suggestion for very late sales.
- **Done (README 21.029, Salem round 4 B, 2026-12-15):** Salem picked 7 days. The seller's sale umiMail says to ship within 7 days; at 5 days the seller
  gets one reminder; at 7 days the seller gets a "Late" umiMail and user id 1 gets "Not shipped in 7 days" with the choice to wait or deny and refund.
  Nothing is refunded by itself. The Sales Section shows "Ship by <day>" or "Late".

### [ ] Quest 140: Show products that were made only in WooCommerce in the uHub (V3.06 end question I, 2026-12-15)
- **What brought it up:** one of the 12 V3.06 end questions. Products made in WooCommerce without a uHub product are listed in Admin Hub → Store → SKU report but don't show in the uHub stores.
- **What:** decide whether they should appear (for example in a Union store) and build it.

### [ ] Quest 141: App push notifications (Firebase for Android, APNs for iPhone) (V3.06 apps, 2026-12-15)
- **What brought it up:** the Android and iPhone app projects (README 21.017). Goes with Quest 65 (Web Push) and Quest 130.

### [ ] Quest 142: WooCommerce webhooks with a secret (optional; V3.06, 2026-12-15)
- **What brought it up:** the store sync (README 21.007/21.008). WordPress already nudges uhub-api and an hourly check catches misses, so this is extra safety only. Steps in README 21.024 item 11.

### [ ] Quest 143: One login across subdomains (Salem CC, 2026-12-15)
- **What brought it up:** Salem CC (JWT site-wide). Only needed if a subdomain must share the uHub login. Steps in README 21.024 item 7.

### [ ] Quest 144: Deeper upload checks: what is inside videos and audio, and virus scanning (Salem AAA, 2026-12-15)
- **What brought it up:** Salem AAA said to leave the unchecked uploads for bonus quests. Pictures are already re-made safely; video and audio are only size and type checked.

### [ ] Quest 145: Choose the Million-Pixel prices per change (V3.06 end question A, 2026-12-15)
- **What brought it up:** V3.06 end question A. Today each pixel can be changed 10 times; the changes cost 1, 2, 4, 8, 16, 32, 64, 128, 256 and 512 PixelTickets (`uhub-api/server/million-pixel.ts`, `costs`). Change the list only if Salem wants other prices.

### [ ] Quest 146: A daily money check that tells user 1 by umiMail (Salem round 4 B, 2026-12-15)
- **What brought it up:** Salem asked that we "don't lose a dime" (README 21.030). The money check is on the admin page and every release, refund and
  payout is guarded, but nobody is told if a sale stops adding up while no one is looking.
- **What:** once a day, run the money check (`moneyCheck()` in `uhub-api/server/store/wallet.ts`) and send user id 1 one priority umiMail only when it finds
  a sale that doesn't add up or an account below zero.

### [ ] Quest 147: Compare UnionWallet with Stripe's real balance (Salem round 4 B, 2026-12-15)
- **What brought it up:** the no-overspend guards (README 21.030) check the store's copy of each WooCommerce order and UnionWallet's own record. The real
  money sits in the Union's Stripe account, which the site never reads.
- **What:** with a read-only Stripe key, read Stripe's balance and payouts each day and compare them with UnionWallet's totals (held + Union's own + owed
  to sellers); umiMail user id 1 when they differ. Read only: never moves money (Salem HH).

### [ ] Quest 148: Error alerts and readable uHub page lines (Salem round 4 A, 2026-12-15)
- **What brought it up:** the new Error traces pages (README 21.031). They show every error, but only when someone opens them, and errors in the uHub page
  point at built files (`index-abc123.js:1:23456`), not the source file.
- **What:** umiMail user id 1 when a new kind of error appears or one suddenly happens many times; and keep the uHub's source maps on the server only
  (never public) so page 19 can show `src/…tsx:line` for browser errors too.

### [ ] Quest 136: Raise the members' video upload limit from 2 GB to 5 GB or more (optional; Salem J, 2026-12-15, 13.060)
- **Code it touches:** `MAX_MEMBER_VIDEO_SIZE` in `uhub-api/server/meme-upload.ts` (MemeBox; 2 GB since 13.059, user 3 keeps 50 GB), the
  UnionRadio / unionTV upload size in `unionradio.ts`, nginx / Apache body limits on the VPS, disk space of the uploads volume.
- **Watch out:** big files take long to upload and to turn into MP4 (one at a time); check disk space and the upload time-outs first.
- **Done when:** a 5 GB video uploads and plays in the preview, and the VPS has room for it.

### [ ] Quest 123: Welcome umiMail for new members (optional; Salem N, 2026-12-15, 13.058)
- **Code it touches (13.058):** `uhub-api/server/umimail.ts` (`sendNotices`), `auth.ts` (after sign-up), Admin Hub → Site settings (`site-settings.ts` + `SiteSettingsPanel.tsx`) for the text.
- **What:** each new member gets one umiMail from the site ("Welcome to the Uminion Union…", how to find UnionRadio, MemeBox, UmiMatch, the
  10,000 buttons), with the text editable by user id 1 in Site settings. Saved by default so it doesn't vanish after 3 days.
- **Done when:** a new throwaway account finds the welcome mail in its Inbox and the text can be changed without code.

### [ ] Quest 20: Automatic backups and a database redundancy plan (1-CC)
- **Code it touches (13.058):** VPS cron + backup script (new `scripts/`), `monitor-extras.ts` (backup age), volumes in `docker-compose.yml`.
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
- **Code it touches (13.058):** `uhub-api/server/memes.ts` (file limit), `includes/uhub/src/features/memebox/*` upload form.
- **Why (Salem):** "maybe increase 10images per post for ppl in memebox to something more ... we will tackle it on around any database optional
  quests together so we can store em properly."
- **Today:** members 10 per post (`MAX_MEME_FILES` in `uhub-api/server/meme-upload.ts`, `MAX_UPLOAD_IMAGES` in `TheMemeBoxImplementation001.jsx`);
  user 3 has no limit, and above 20 files user 3's upload is split into "." posts of 20, 5 minutes apart (13.046).
- **Think about first:** disk space (Traffic → Databases + Growth show the uploads folder), the 50 GB per-file limit (Quest 74), backups of the
  uploads folder (Quest 20), and how the MemeBox shows many pictures in one post (the zoom view pages through them; the feed loads only the
  first). A higher limit for trusted members only is also possible (like user 3).
- **Done when:** Salem has picked the new number (and for whom), it is set in both places, and a post with that many files was tested.

### [~] Quest 41: Give production WordPress a named volume (section 15)
- **Fixed in code in V3.06 (README 21.015): named volume uminion_wordpress_site. Done once the one-time copy (README 21.023 step 2) runs on the VPS.**
- **Code it touches (13.058):** `docker-compose.yml` (WordPress volume), `scripts/deploy-vps.sh`, README 14–15.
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
- **Code it touches (13.058):** WordPress admin / Astra parent theme on the VPS (anonymous volume, Quest 41 first).
- **What:** Astra 4.14.0 has an update available.
- **Plan:** don't update during recovery. Afterwards, take a backup (Quest 20), update in the local preview first, check the child theme still looks and behaves the same, then update production.
- **Confirm the active theme first (section 15):** section 15 says "Astra is the intended active theme". The uHub front page ([front-page.php](wp-content/themes/astra-child/front-page.php)) is in the **child** theme, so the WordPress options should read `stylesheet = astra-child` and `template = astra`. If `stylesheet` were `astra`, the uHub front page wouldn't load at all.
- The Astra parent files sit in WordPress's anonymous volume, so do Quest 41 before this one.
- **Moved to Optional Extras by Salem (2026-12-12); right after Quest 41).**

### [ ] Quest 18: CI rebuilds the frontend and fails if `dist/` is stale (1-BB)
- **Code it touches (13.058):** `.github/workflows/deploy.yml` (or a new check workflow), `includes/uhub/package.json` build.
- **What:** [deploy.yml](.github/workflows/deploy.yml) ships whatever `dist/` was committed. The history shows "previous commit didn't have updated bundle".
- **Plan:** in the `validate` job, run `npm ci` and `npm run build` for `includes/uhub` and `includes/pantry-finder`, then fail if `git diff --exit-code -- '*/dist'` finds differences. Run the full `uhub-api` test suite there too.
- **Moved to Optional Extras by Salem (2026-12-12):** "our code is working fine now with the bundles and i dont want this to mess it up."

### [ ] Quest 85: Move the old PHP into the React/Express app (optional, top 10; Salem, 2026-12-14)
- **Code it touches (13.058):** `includes/*.php` (commented out), front-page.php legacy JS/forms (protected), matching Express routes in `uhub-api/server/`.
- **Doable:** the 24 radio PHP files and the legacy PHP login in `front-page.php` are plain "read the form, talk to MySQL, answer" scripts; each
  becomes an Express route in uhub-api, and the page parts become React. WordPress itself (and WooCommerce) stays PHP; only our own PHP moves.
- **Also removes:** `require_once('/app/includes/db.Conn.Ver01.php')` at the top of `front-page.php`, which stops the whole page from loading
  when that private file is missing or MySQL refuses it (it has broken loading before), and the hand-written SQL in the old login (Quest 38).
- **Order:** the radio files go with Quests 79–82; the login and the rest after that. ~~Until then: make that `require_once` fail softly.~~
  Done in 13.052 (Salem): it loads softly now; the page loads even when the file is missing or MySQL refuses it.
- **13.053:** the radio part is replaced (not ported): the new UnionRadio uses Express routes on SQLite; the 24 radio PHP files are no longer
  called by anything (they stay in `/root/private-includes`, untouched). Left: the legacy PHP login and `db.Conn.Ver01.php`.

### [ ] Quest 83: Auto-DJ (optional; Salem, 2026-12-14: "if nothing is scheduled nothing plays", revisit later)
- **Code it touches (13.058):** `uhub-api/server/unionradio.ts` / `unionradio-rules.ts` (what airs when nothing is scheduled), `lib/radio-engine.ts`.
- **Today's rule stays:** nothing scheduled → silence. Later idea: when nothing is scheduled, play from the archive (most upvoted, or the
  member's favorite broadcasters), clearly marked "replay".

### [ ] Quest 84: Convert uploaded audio and even out the volume (optional; Salem, 2026-12-14)
- **Code it touches (13.058):** `uhub-api/server/unionradio.ts` upload path, ffmpeg (`ffmpeg-static`), `unionradio-rules.ts`.
- > Salem: "i dont want to do this cause we dont know what our users are gonna upload…"
- **Idea only:** turn every upload into one format (for example AAC/M4A) and level the loudness so no episode is much louder than the next.
  ffmpeg is already in uhub-api. Not planned; revisit if members complain about volume jumps or a format that won't play.

### UnionRadio extras (optional, after security; Salem, 2026-12-14, 13.053). One quest each; Salem picks which, when.
### [ ] Quest 90: Station ID moments: a short "You're listening to UnionRadio" sting between shows (recorded by members or admins).
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
### [ ] Quest 91: "Now on air" strip: a thin line on the front page (outside the hub) naming what plays on Channel 1, tap to listen.
- **Code it touches (13.058):** Front page outside the hub: a new small mount in `includes/uhub/src/main.tsx`/`boot.ts` (front-page.php is protected), `lib/radio-engine.ts`.
### [ ] Quest 92: "Up next" countdown with the 3-second preload: a live countdown to the next show on your channel (13.053 has the "Up next"
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
  list and the preload; the countdown is the extra).
### [ ] Quest 93: Episode reactions on a timeline: emoji reactions saved at the second they were sent, replayed over the archive copy.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
### [ ] Quest 94: Shout-out queue: short written shout-outs a host can read out live; the host approves each.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
### [ ] Quest 95: Rally countdown special: a countdown channel before a union event or rally, with the event card.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
### [ ] Quest 96: Broadcaster badges (first episode, 10 episodes, 100 listeners…).
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
### [ ] Quest 97: Archive time machine: "what was on UnionRadio on this day" in past years.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
### [ ] Quest 98: Live premiere chat: a chat room opened for a scheduled episode while it airs.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
### [ ] Quest 99: "I was there" stamp: listeners who heard a premiere live get a stamp on their profile.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
### [ ] Quest 100: Weekly top 10 (by upvotes and plays), as its own replay station.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
### [ ] Quest 101: Private downvote reasons: a downvote can carry a short reason only the broadcaster sees.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
### [x] Quest 102: unionTV: video uploads from the same UnionRadio button, after UnionRadio is fully completed (13.053 keeps the sound of a
- **13.059 (Salem B.2.1–B.2.3):** built as **Go-Live!** (camera, 10 min, queue on channel 1 alone / else 3) and **unionTV#15** (shows of up to 3 per member, MP4/MOV episodes up to 60 min, follows, favorites), from the projector button 15 and the UnionRadio form. (done in the preview, README 13.059; live after Salem's push)
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`, `broadcasts.ts`, `streamed-uploads.ts`, ffmpeg (video), a new player in `features/unionradio/`.
  video only).
### [ ] Quest 103: Broadcaster profile banner (a wide picture on the broadcaster's page).
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
### [ ] Quest 104: Pinned episodes: up to 3 "start here" episodes per broadcast.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
### [ ] Quest 105: Listener streaks (days in a row listening), shown to you and to the broadcaster.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
### [ ] Quest 106: Store tie-ins: a broadcast can show a product from its host's store while it airs.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`, `uhub-api/server/products.ts`, `stores-data.ts`.
### [ ] Quest 107: Local stations: channels for one Sister Union / region.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
### [ ] Quest 108: Language tags: mark the language of an episode; filter by it.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
### [ ] Quest 109: Kid-safe mark: FAR FUTURE only, never before the 3rd birthday. Salem: "our website is not kid friendly nor designed for kids".
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
### [ ] Quest 110: Broadcaster dashboard: plays, listeners, favorites, followers and comments per episode.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
### [ ] Quest 111: First-listen notification: tell a broadcaster when their episode gets its first listener.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`.
### [ ] Quest 112: UnionRadio GIF logo rotation (Salem D, 2026-12-14, 13.054). The old front page swapped the record button for a random
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/radio-ui.tsx` / hub header logo, GIFs in `public/EmojisForUminionWebsite/`.
  `/includesUserPictures/UminionRadioGIFversion01–10.webp` while you held it to record (`playGifs`, `gifs` / `gifs002`, `playNextGif`,
  `stopGif`; now commented out in front-page.php). Bring it back in the new UnionRadio: on the Record button while recording, and/or as the
  channel picture when a show has no cover. Pictures are already in `includesUserPictures/` (shipped by both Dockerfiles).
### UnionRadio extras, round 2 (optional; Salem EE, 2026-12-15, 13.058). Already listed before and not repeated: host badges = 96, listener streaks = 105, shout-out queue = 94, local union channels = 107, broadcast video = 102.
### [ ] Quest 124: Tip jar: listeners tip a broadcaster through WooCommerce (after Quest 16; a verified payment webhook like Quest 17, never free credit).
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`, WooCommerce.
### [ ] Quest 125: Merch drops: a broadcaster shows a limited item from their store during a live show (builds on Quest 106).
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`, `products.ts`.
### [ ] Quest 126: Live polls: the host asks a question, listeners tap an answer, results show live on the LIVE NOW bar.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`, Socket.IO in `index.ts`, `radio-takeover.tsx`.
### [ ] Quest 127: Visualizer tiles: a moving sound picture on the playing tile (Web Audio analyser; off with reduced motion, Quest 120). Video itself = Quest 102.
- **Code it touches (13.058):** `radio-ui.tsx`, `lib/radio-engine.ts`.
### [ ] Quest 128: Applause button: a short clap reaction during a live show, counted per airing (one per member per minute).
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`, `unionradio-audience.ts`.
### [ ] Quest 129: Countdown lobby: before a scheduled premiere, a waiting room with a countdown and who is waiting.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`, `radio-header-ticker.tsx`.
### [ ] Quest 130: Offline saves: save an episode on the phone to listen without internet (needs the app work of Quest 118; respects the broadcaster’s choice).
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`, service worker (Quest 118).
### [ ] Quest 131: Talk topics board: members suggest topics for Channel 2 talks and vote on them; a talk can answer a topic.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`, `community-votes.ts`.
### [ ] Quest 132: Union choir: several members record the same song/chant separately; the site lines them up into one track (far future; ffmpeg).
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`, ffmpeg (`ffmpeg-static`).
### [ ] Quest 133: Year in UnionRadio: each member’s yearly summary (hours listened, top broadcasts, talks made), sent by umiMail.
- **Code it touches (13.058):** `includes/uhub/src/features/unionradio/*`, `lib/radio-engine.ts`, `uhub-api/server/unionradio*.ts`, `umimail.ts`, `logs.sqlite` `radio_events`.
### [x] Quest 115: Remove the World Feed's "Log-in to: View & Use" (Salem L, 2026-12-14, 13.055). Logged-out visitors now see that text
- **13.059:** logged-out visitors read the World Feed; posting, replying and voting still need log-in. (done in the preview, README 13.059; live after Salem's push)
- **Code it touches (13.058):** `includes/uhub/src/features/hub/BroadcastView.tsx` (World Feed logged-out text), `uhub-api/server/social-posts.ts` (public read).
  instead of "No posts yet" (`features/profile/WorldFeed.tsx`, `data-world-feed-login`; the API answers guests `loginRequired: true` in
  `social-posts.ts`). Later, if the World Feed should be readable without an account, show the posts again (likes/replies still need an account).
### [ ] Quest 116: More reaction emojis on chat messages and World Feed posts (Salem K, 2026-12-14, 13.055). Today there are the two green
- **Code it touches (13.058):** `uhub-api/server/community-votes.ts` (+ a reactions table in `init-data.cjs`), `includes/uhub/src/components/GreenThumbs.tsx`, chat + World Feed message menus.
  thumbs only (`components/GreenThumbs.tsx`, GreenEmoji002/003). Add more emojis from `public/EmojisForUminionWebsite/` (counts only, no
  effect on hiding; only the two thumbs count toward hide 5 / report 10 / delete 30).
### [x] ~~Quest 117: No browser-grey buttons anywhere (Salem M, 2026-12-14, 13.055).~~ **DONE in 13.056 (Salem PP):** `ghost`/`link` in `button.tsx` now have a transparent background with white/orange text; chat tabs too. The `ghost` and `link` looks in `components/ui/button.tsx`
- **Code it touches (13.058):** `includes/uhub/src/components/ui/button.tsx`.
  set no background, and the uHub has no Tailwind reset (`preflight: false`), so those buttons show the browser's light grey. 13.055 fixed it
  for the profile's person buttons (`PersonActions.tsx`). Do it once for all: give `ghost`/`link` a transparent background in `button.tsx`.
### [ ] Quest 119: Members choose their UnionRadio tile colours or pictures (Salem E, 2026-12-14, 13.056). Today a tile shows the
- **Code it touches (13.058):** `uhub-api/server/unionradio.ts` (tile colour/picture columns), `init-data.cjs`, `includes/uhub/src/features/unionradio/radio-ui.tsx` (tiles), `BroadcastEditor.tsx`.
  episode's cover, else the broadcast's cover, else colours picked at random per broadcast (a new gradient per episode, new each visit;
  `broadcastHue` / `tileBackground` in `features/unionradio/radio-ui.tsx`). Let a broadcaster pick fixed colours (or a picture) for their
  broadcast and episodes in My Broadcasts, saved on `UserBroadcasts` / `UserBroadcastEpisodes`.

### [ ] Quest 54: One place for all logs, kept 7 days, turned into analytics (~~before security~~ out of date: moved to Optional Extras, top 10; added 2026-12-12)
- **V3.06 round 4 (README 21.031):** uhub-api's errors now also land in `error_traces` (logs.sqlite, 90 days) with where in the code, the request id and
  the member, shown on Traffic pages 18 and 19. WordPress, nginx and pantry-api logs are still separate (the rest of this quest).
- **Code it touches (13.058):** `uhub-api/server/monitor.ts`, `monitor-db.ts`, `logs.sqlite`, `features/hub/TrafficModal.tsx`, nginx/Apache logs.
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
- **Code it touches (13.058):** `uhub-api/package.json` (`sanitize-html`, `sharp`, `ffmpeg-static`), Dockerfiles.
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
- **Code it touches (13.058):** README section 18, `local-preview/`, `docker-compose.preview.yml`.
- **What (Salem):** find out which kinds of environments exist (for example a dev container, running everything in Docker, pinned Node
  versions, a setup script) so others can work in exactly the same setup as production.
- **Done when:** a short comparison with a recommendation is written in the README (section 16 or later, for contributors), and Salem has chosen one.

### [~] Quest 61: Run the four locally failing tests the production way, once (added 2026-12-12)
- **13.059:** ran the API tests in the production image's Linux build stage (Node 22): 132 pass; the 10 deploy-script tests need `bash` + `git`, which the image doesn't have (they pass on Windows: 144/144).
- **Code it touches (13.058):** `uhub-api/tests/*.test.mjs` (the ones that failed locally), Docker test run.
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

### [~] Quest 64: Find hand-written styles nothing uses (Salem, 2026-12-13)
- **13.059 (part):** `index.css` has "THIS MIGHT NOT BE GETTING USED" notes on 5 rules nothing uses; nothing deleted. `front-page.php` styles not checked (protected file).
- **Code it touches (13.058):** `includes/uhub/src/index.css`, `wp-content/themes/astra-child/style.css`, front-page.php `<style>` (protected).
- **Why:** `uhub.css` is generated by Tailwind at every build, so it never keeps unused styles (README 13.040). The **hand-written** CSS was never checked:
  the big `<style>` blocks in `front-page.php`, `style.css`, `includes/uhub/src/index.css` and any CSS files of the pantry finder.
- **Do:** list every hand-written selector that no page, PHP file or script seems to use, and put this comment next to each one (do not delete):
  `/* this might not be getting used; please double check */`. Some classes are added by JavaScript or WordPress at run time, so a search alone
  can't prove a style is unused; that's why it's a comment, not a deletion.
- **Done when:** the comments are in, the page looks the same in the preview, and Salem decides later what to remove.

### [ ] Quest 65: UmiMatch notifications when the browser is closed (Web Push) (added 2026-12-13)
- **Code it touches (13.058):** New push routes in `uhub-api/server/`, service worker (Quest 118), `features/umimatch/` notifications.
- **Today (13.041):** notifications show while uminion.com is open in a tab (a browser notification if allowed, otherwise a note on the page).
- **To reach a closed browser or a phone in a pocket:** a service worker on uminion.com, a Web Push server key pair kept in the VPS env (never in git),
  the `web-push` package in uhub-api, and a table of members' push subscriptions. Salem approves the new package and the key setup first.
- **Done when:** a member who said Yes gets the notification with the site closed, and can turn it off in UmiMatch Settings.

### Efficiency Upgrades

### [ ] Quest 58: Replace the slow pictures (over 0.33 s) in production
- **Code it touches (13.058):** `includesUserPictures/`, `scripts/make-web-pictures.cjs`, site picture links in the hub + front-page.php (protected).
- **What (Salem, item G of the final lag batch):** each picture should load in 0.33–0.50 s or faster. These were slower in session 4
  (details and sizes in Quest 5's "Slow pictures" note):
  - store 3 and 4 badges and banners in `/data/uploads/store-images/` (4 files; missing in the preview copy, so check them in production);
  - the two UnionNews#14 pictures `union-news-14-1784299009676.jpg` (555 KB) and `union-news-14-1784299024337.jpg` (283 KB);
  - WebP pictures in `includesUserPictures` at 0.34–0.58 s, mostly because many load at once: UnionRadioLogoVersion002 (313 KB),
    WYSad001 (330 KB) and 14 smaller ones.
- **Tips:** re-save pictures over 150 KB smaller; HTTP/2 (Quest 5) removes most of the "many at once" delay.
- **Done when:** each of these loads in 0.50 s or less in production.

### [~] Quest 50: Move every picture off the private server folder (2026-12-12, 6-A/B/G)
- **Code it touches (13.058):** `/root/private-includes` pictures, `scripts/make-original-pictures.cjs`, `includesUserPictures/`, front-page.php links (protected).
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
- **Code it touches (13.058):** Preview data volume `uploads/`, `QuadrantsModal.tsx` product pictures.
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
- **Code it touches (13.058):** `scripts/make-web-pictures.cjs`, `picture-assets.ts`, favicons in front-page.php (protected).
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
- **Code it touches (13.058):** `uhub-api/server/site-bans.ts`, `umimatch.ts` (PermaBan address save), production check.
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
- **Code it touches (13.058):** `includes/uhub/src/features/umimatch/` games (`UmiMatchArt.tsx`, tic-tac-toe), `uhub-api/server/umimatch.ts` games routes.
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

### [~] Quest 68: Grow the TrafficButton (Salem, 2026-12-13: "once that's up and going we can upgrade it over time")
- **V3.06 (README 21.028, Salem 2026-12-15):** new Traffic page "Store sales" (user id 1 only): sales per period, who bought which product from which seller, whether sellers ship and how long they take. The other ideas below are still open.
- **V3.06 round 4 (README 21.031, Salem 2026-12-15):** two more Traffic pages for user id 1, "Error traces" and "Error trace detail": where in the code each
  error happened (file, line, function), which request (route, status, request id), which member, and the cleaned stack. Ideas for more: Quest 148.
- **Code it touches (13.058):** `includes/uhub/src/features/hub/TrafficModal.tsx`, `HealthPages.tsx`, `uhub-api/server/monitor*.ts`, `*-stats.ts`, `astra-child/inc/uminion-traffic.php` (protected).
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
- **Code it touches (13.058):** The whole uHub (`includes/uhub/src/**`) on real devices; no fixed file list.
- **Why (Salem):** everything must work with a finger and with a mouse, without a touch being read as a mouse click (or the other way) by accident.
- **Known (13.042):** UmiMatch uses pointer events (one code path for finger, mouse and pen) and was checked at phone and desktop sizes. Not yet
  checked: places that listen for touch AND mouse separately, which can fire twice on some phones: the centre-view dividers in
  `features/hub/BroadcastView.tsx` and the hub file `MainUhubFeatureV001ForMyProfileModal.tsx`, and the MemeBox (`TheMemeBoxImplementation001.jsx`).
  The legacy front page has no touch listeners.
- **Do:** switch those to pointer events; check tap targets are at least ~44 px; check nothing only works on hover; then click through the site on a
  real phone, a tablet and a desktop (and with a mouse on a touch laptop).
- **Done when:** the list of checked screens is written here with any fixes.

### [ ] Quest 89: Stop the old front-page `label` style from dimming the uHub (optional; Salem, 2026-12-14: "make this an optional quest if you see it keep reshowing up")
- **Code it touches (13.058):** front-page.php `label` rule (protected) or a counter-rule in `includes/uhub/src/index.css`.
- **What:** [front-page.php](wp-content/themes/astra-child/front-page.php) line ~812 has a page-wide rule `label { font-size: 24px; font-weight: 700;
  color: #a1a1a1; opacity: 0.4; width: calc(100% - 48px); … }` (with `label:hover` / `input[type="radio"]:checked + label` → opacity 1, line ~805).
  It was made for the old radio's archive tabs, but it reaches every `<label>` inside the uHub too, so labels look grey, bold, oversized and
  "switched off" until hovered.
- **Seen so far:** UmiMatch Settings switches (13.050; fixed there only, with `switchLabel` in `UmiMatchSettings.tsx`). UnionRadio's Share
  form and volume (13.053; labels styled inline there). **Same family, new (13.053):** a page-wide `button` style gives buttons without their own
  background a white background, hiding light text; UnionRadio sets `bg-transparent` on every button. Check for it with the labels.
- **13.054, the button half found (Salem P):** not a front-page rule. The uHub's Tailwind has `preflight: false` (tailwind.config.js), so a uHub
  `<button>` with no background class of its own shows the browser's default light grey (rgb 240,240,240) and dark text. **Seen:** the profile
  window's Add Friend and Block/Ignore buttons (`PersonActions`); the radio mini bar + Top 3 preview (fixed in 13.054: they were portaled outside
  `.uhub-root`, now `radioPortalRoot()`). **One-place fix (waiting for Salem's yes, it changes every such button at once):** in `src/index.css`
  `.uhub-root button { background-color: transparent; color: inherit; }` (what preflight would do), then check each screen for buttons that
  relied on the grey.
- **Where else it can show (files with labels, count):** `MainUhubFeatureV001ForAddProductModal.tsx` (20), `UmiMatchSettings.tsx` (14, the rest
  of its labels), `MainUhubFeatureV001ForEditProductModal.tsx` (13), `CreateBroadcastView.tsx` (12, the MyBroadcasts maker), `AdminHub.tsx` (7),
  `TheMemeBoxImplementation001.jsx` (6), `MainUhubFeatureV001ForSettingsView.tsx` (6), `UnionNews14FrontPageAdminModal.tsx` (4), `AuthModal.tsx` (4,
  Log In / Sign Up), `UmiMatchView.tsx` (2), `ReportDialog.tsx` (2), `ProfilePhotoEditor.tsx`, `MainUhubFeatureV001ForMyProfileModal.tsx` (the
  page-number box), `SitePageModal.tsx`, and `components/ui/label.tsx` (the shared Label used by many of these).
- **Fix (one place, not file by file):** scope the old rule to the old radio's tabs (for example `.tabs label`, line ~714, which already exists)
  instead of every `label` on the page, or add one uHub rule `.uhub-root label { opacity: 1; color: inherit; font-size: inherit; font-weight:
  inherit; width: auto; }`. Then remove the 13.050 `switchLabel` patch. Best done with Quest 79 (the old radio is retired then anyway).
- **Keep a list here:** every time a dimmed label turns up again, add the screen to "Seen so far".
- **Done when:** the old rule no longer reaches the uHub, and the screens listed above were checked on desktop and phone.

### [~] Quest 72: Tidy the z-index numbers (which layer sits on top) (optional; Salem, 2026-12-13)
- **13.059 (part):** the ladder as it stands is written at the top of `index.css`; nothing moved yet.
- **Code it touches (13.058):** `includes/uhub/src/index.css`, `lib/uhub-portal.ts`, every `z-[…]`/`zIndex` in `includes/uhub/src/**`, front-page.php (protected).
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
- **Code it touches (13.058):** `uhub-api/server/picture-assets.ts`, `uhub-api/package.json`, Dockerfile.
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

### [ ] Quest 152: In the apps, one press of the phone's volume buttons votes on what is playing (optional; Salem, 2026-12-17, README 22.032)
- **What (Salem):** "Add optional quest for apps that volume one click controls upvote and downvote." In the Apple and Android apps, one press
  of a volume button gives the green thumbs vote on what is playing: volume up = upvote, volume down = downvote (our reading; see "Salem decides").
- **Builds on:** Quest 118 (the Capacitor apps in `apps/uminion-app/`, Android and iPhone projects). A website in a phone browser cannot catch
  the volume buttons, so this is for the installed apps only.
- **Code it touches:** `apps/uminion-app/` (a small native piece or Capacitor plugin that hears the volume buttons), `includes/uhub/src/lib/radio-engine.ts`
  (what is playing now), `includes/uhub/src/components/GreenThumbs.tsx` and `uhub-api/server/community-votes.ts` (the vote itself, same rules as a tap).
- **Look into:**
  - The volume buttons also change the volume. Decide whether one press only votes, or votes AND changes the volume, and how to keep
    holding the button working as normal volume control (for example: a single short press votes, holding changes the volume).
  - Show a small "Upvoted" / "Downvoted" note so the vote is never a surprise, and a second press of the same button takes the vote back.
  - Only vote when something is playing and the member is logged in; a logged-out press does nothing (or asks to log in).
  - Apple may not accept an app that takes over the volume buttons. Check Apple's rules before building the iPhone side.
- **Salem decides:** which button does which (up = upvote is our guess); UnionRadio only, or also Go-Live!, unionTV#15 and the MemeBox; and
  whether it can be switched off in Settings (on or off by default).
- **Done when:** in both apps, one press votes on the airing episode or talk, the vote shows like a tap on the green thumbs, and holding a
  volume button still changes the volume.

## Part 7, continued: Chatroom ideas to tackle later (Salem, 2026-12-31, README 22.083)

Added by Salem on 2026-12-31 with the MiiiiniPatchUpdate batch (README 22.083 and section 32, which built the first list). These are the
second list: ideas for later, not started. Optional, like the rest of Part 7. Numbered from 200 so they never meet the umiRO branch's
quests (155–199). Each names the code it would touch today. A repeated item in Salem's list is listed once.

### [ ] Quest 200: A real home Sister Union for Chatroom 3 (Salem, 2026-12-31)
- **What:** a member picks a home page in Settings (or a page admin approves them), and that opens its Chatroom 3; the password stays as a
  backup. "Only that Sister Union's members" then becomes true instead of "anyone with the password".
- **Code it touches:** `uhub-api/server/chatroom-lock.ts`, `chat.ts` (`refused()`), a `users.home_page` column (`init-chat-extras.cjs`,
  `db-types.ts`), Settings in the hub, the chat window's password screen.
- **Done when:** a member of page #24 opens #24's Chatroom 3 without a password, others still need it, and Admin Hub can approve a request.

### [ ] Quest 201: Page moderators (Salem, 2026-12-31)
- **What:** the high-high admins who already run regional stores 1 to 30 can hide, restore and ban in their own page's rooms, every action
  logged, as uA does for UnionRadio#15. Thirty pages is too many rooms for one person to watch.
- **Code it touches:** `admin-roles.ts` (who runs which store), `chat.ts`, `chat-safety.ts` (a page-limited version of the tools),
  `radio-moderation.ts` (the pattern), an Admin Hub panel + adminHelp page.
- **Done when:** a store admin can act only in their page's 7 rooms, and user id 1 sees every action in a log.

### [ ] Quest 202: A pinned notice in each room (Salem, 2026-12-31)
- **What:** one message at the top of a room (rules, tonight's event, the page's store) set by the page admin. Newcomers know what the room
  is about before they type.
- **Code it touches:** `ChatroomLooks` (a `room_notices` JSON beside `room_descriptions`), `chat-looks.ts`, `ChatroomsAdminPanel.tsx`, the chat window.

### [ ] Quest 203: Show where people are (Salem, 2026-12-31)
- **What:** the uHome-Hub's 30 page buttons and each room tab show how many people are in them right now (the server already counts this
  for the health page, `chatPresence()`). People go where the talk is, and empty rooms stop feeling dead.
- **Code it touches:** `chat.ts` `chatPresence()`, a public counts route (numbers only), the hub's page buttons, the chat window's ☰ list.

### [ ] Quest 204: A "typing…" line (Salem, 2026-12-31)
- **What:** "2 people typing" under the messages, never naming anonymous people. Chat feels alive.
- **Code it touches:** `chat.ts` (a throttled `typing` event per room, counts only), the chat window.

### [ ] Quest 205: Share a product into the page's chat (Salem, 2026-12-31)
- **What:** each regional store already has a chatroom field. Show a "Store #24" button in that page's chat and let sellers post a product
  card that opens the close-up (Through-the-Union items still check out the normal way). Chat and stores feed each other.
- **Code it touches:** `server/store/catalog.ts`, `chat.ts` (a `product_id` on messages), the chat window, `lib/product-share.ts`.

### [ ] Quest 206: More reactions (extends Quest 116) (Salem, 2026-12-31)
- **What:** extra emojis from the site's own set, counts only; the two thumbs still decide hide, report and delete. People can say more
  than yes or no. Salem: best if user id 1 can add different emojis and reactions from the Admin Hub.
- **Code it touches:** `ReactionEmojisPanel.tsx` (already uploads reaction emojis for UmiMatch), `chat.ts`, a `ChatMessageReactions` table.

### [ ] Quest 207: Turnout count on voting day (Salem, 2026-12-31)
- **What:** on the 31st, show "38 members have voted" (a count only, never how), to pull people in without giving away the result.
- **Code it touches:** `chat-motions.ts` (count of distinct voters per page per cycle), `ChatMotionsPanel.tsx`.

### [ ] Quest 208: Find a motion (Salem, 2026-12-31)
- **What:** type a motion number or a word in "Earlier days" to jump straight to it.
- **Code it touches:** `chat.ts` `loadArchivedMessages` (a search by `motion_number` or words), the archive view in the chat window.

### [ ] Quest 209: Careful-reader badge (Salem, 2026-12-31)
- **What:** members who second motions that go on to pass earn a small yearly profile badge, rewarding people who read closely.
- **Code it touches:** `chat-motions.ts` (seconded_by on passed motions), the profile badges.

### [ ] Quest 210: Union-wide motions (Salem, 2026-12-31)
- **What:** when the same idea passes in Sister Unions #01–#09, it is listed in all the other #01–#09 automatically for the following
  election to be voted on.
- **Code it touches:** `chat-motions.ts` (a "carried" motion type and how "the same idea" is decided: by hand by user id 1 at first),
  `PassedMotionsPanel.tsx` (README 32.10).

### [ ] Quest 211: Upgrade bought pixels to advertise something (Salem, 2026-12-31)
- **What:** let a member's bought Million-Pixel pixels carry an advertisement (extra points if it leans towards something time-capsule related).
- **Code it touches:** `million-pixel` routes and `MillionPixelView.tsx`, `inventory.ts`; money rules in CLAUDE.md apply (the Union pays nothing).

### [ ] Quest 212: Now-listening chip (Salem, 2026-12-31)
- **What:** a small "Listening to CH 1" beside your name while UnionRadio plays, only if you switch it on.
- **Code it touches:** `lib/radio-engine.ts`, `chat.ts` (`usersInRooms` gets an optional chip), Settings.

### [ ] Quest 213: umiRO guild rooms (Salem, 2026-12-31)
- **What:** each umiRO guild gets a room under #10 that only its members see, with the guild list read from the game.
- **Code it touches:** `user-chatrooms.ts` + the invite-only rooms of 22.083 (`user_chatroom_members`), the umiRO portal (guild list).

### [ ] Quest 214: First-visit tour (Salem, 2026-12-31)
- **What:** three short bubbles the first time someone opens a chat (switching rooms, the A button, Share), never shown again.
- **Code it touches:** the chat window (one localStorage flag).

### [ ] Quest 215: Life behind the lock (Salem, 2026-12-31)
- **What:** rooms that need a login show "12 messages today, 4 people here" to logged-out visitors, never the messages themselves.
- **Code it touches:** `chat-stats.ts`/`ChatDailyStats` (today's count), `chatPresence()`, the chat window's "You must be logged in" screen.

### [ ] Quest 216: A word explainer (index / dictionary / glossary) (Salem, 2026-12-31)
- **What:** words like unionDollars, PixelTickets and umiMail get a faint underline with a one-line explanation on tap.
- **Code it touches:** a small glossary file in `includes/uhub/src/lib/`, the chat message renderer.

### [ ] Quest 217: Union birthdays (Salem, 2026-12-31)
- **What:** on a member's sign-up anniversary, a small cake shows beside their name for the day.
- **Code it touches:** `users.signed_up_at`, `chat.ts` (formatChatRows), the chat window.

### [ ] Quest 218: Union day number (Salem, 2026-12-31)
- **What:** each new day heads the room with a label like "Day 1,234 of the union".
- **Code it touches:** `chat-days.ts` (a start date chosen by Salem), the chat window.

### [ ] Quest 219: Draw together (Salem, 2026-12-31)
- **What:** a small shared canvas per room per day, reusing the Make Art Together code from UmiMatch, in one of the rooms of page #10.
- **Code it touches:** `features/umimatch/UmiMatchArt.tsx`, `chat.ts` (strokes per room per day), the archive at midnight.

### [ ] Quest 220: Word of the day (Salem, 2026-12-31)
- **What:** using the day's word earns a small sparkle on your message, teaching union words as people play.
- **Code it touches:** the glossary of Quest 216, `chat.ts` (a `sparkle` flag set by the server), the chat window.

### [ ] Quest 221: UmiMatch: date anonymously for the first 100 hours (Salem, 2026-12-31; a possible upgrade)
- **What:** for the first 100 hours of a match nobody sees pictures, names or age; only gender, and even that is optional.
- **Code it touches:** `uhub-api/server/umimatch.ts`, `features/umimatch/` (README section 17).

### [ ] Quest 222: Posting streaks (Salem, 2026-12-31)
- **What:** posting on 5 days in a row shows a small flame beside your name; streaks only, no rewards.
- **Code it touches:** `ChatDailyStats` is counts only, so a small per-member day list (`ChatStreaks`), `chat.ts`, the chat window.

### [ ] Quest 223: Read aloud (Salem, 2026-12-31)
- **What:** a speaker button on each message using the browser's own voice (speechSynthesis), free.
- **Code it touches:** the chat window (message menu), the A tools.

### [ ] Quest 224: A note in the rooms saying what time zone each room is on (Salem, 2026-12-31)
- **What:** each room says which clock its day follows (#01–#04 Eastern, #05–#06 Central, #07 Mountain, #08 Pacific, #09–#30 Eastern), so
  people know when midnight moves today's messages into Earlier days.
- **Code it touches:** `chat-days.ts` (`pageTimeZone`), the chat window's right panel.

### [ ] Quest 225: Hide scores (Salem, 2026-12-31)
- **What:** a choice to hide thumbs counts for people who find them stressful; the rules still run. Or hide scores until they reach 10+.
- **Code it touches:** `components/GreenThumbs.tsx`, the A tools (`chat-look.ts` prefs).

### [ ] Quest 226: Home Screen widget (Salem, 2026-12-31)
- **What:** a phone Home Screen widget (Android and iPhone) for the chat rooms (for example the rooms you follow and their new messages).
- **Code it touches:** `apps/uminion-app` (native widget code: Android App Widget, iOS WidgetKit), a small read-only route for the counts.

### [ ] Quest 227: Android "Reply" from the notification (from the 22.083 build, needs a native build)
- **What:** 22.083 made "Reply from the notification" work on iPhone (category CHAT_REPLY, `AppDelegate.swift`). Android needs native code to
  show a reply box on a notification (Firebase shows its own notification, which has no reply box): a small `FirebaseMessagingService`
  that builds the notification with a `RemoteInput`, sending the words with the notification's `replyToken` to `/api/chat/notification-reply`.
- **Code it touches:** `apps/uminion-app/android/` (Java), `uhub-api/server/push.ts` (send chat notices as data-only to Android).
- **Done when:** on an Android phone, a reply notification has a Reply box and the words appear in the room.

## Part 8: Secondary Optional Quests (need Salem on the server or in an account) <!-- was "Part 8: The very last quest" (Quest 43 alone) until 2026-12-16 -->

Added by Salem on 2026-12-16: these 11 quests can only be finished with Salem on the VPS, in WordPress or Hostinger, or in an outside
account (mail service, app stores), so they wait here until Salem is ready. Each keeps its full text, its number and its old status.
They are in the order they had in this file. Quest 43 stays the very last quest of the whole list.

### [~] Quest 73: WooCommerce email: let WordPress send email (an SMTP mail plugin) (Part 2; moved from Optional Extras by Salem, 2026-12-14; first added 2026-12-13: "we have no mail or email plugin right now")
- **Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16):** needs Salem on the server or in an account, so it waits until Salem is ready.
- **Replaced in V3.06 (Salem T): no mail plugin; the site's own umiMail queue sends store notices (README 21.006, 21.008).**
- **Code it touches (13.058):** WordPress plugins only (SMTP plugin on the VPS); `astra-child/inc/uminion-traffic.php` `alert-mail` route (protected) reads it.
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

### [ ] Quest 11: WordPress-side caching with LiteSpeed and Hostinger CDN (2-C)
- **Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16):** needs Salem on the server or in an account, so it waits until Salem is ready.
- **Code it touches (13.058):** Hostinger panel / LiteSpeed only (no repo code), maybe `astra-child/functions.php` (protected).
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

### [ ] Quest 88: Room for more visitors at once (Apache workers and the proxy path) (from the 13.047 heavy test; Salem decides)
- **Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16):** needs Salem on the server or in an account, so it waits until Salem is ready.
- **Code it touches (13.058):** VPS Apache `mpm_prefork` settings / production nginx site config (README 14–15); no app code.
- **Found (preview, 13.047):** every open uHub keeps one live connection (Socket.IO), and in the WordPress container's Apache (prefork) each one
  holds one of 150 workers. About 150 open uHubs at once could leave no worker for anyone, including WordPress and WooCommerce pages. With only 5–10
  spare workers, bursts of messages waited for Apache to start more (send p95 2.9 s, worst 13 s); with 40 spares the same test gave p95 0.25 s.
  The API itself answered every route in about 10 ms of work.
- **Options (Salem picks; each is a server change):** (1) raise Apache's spare and maximum workers; (2) let production nginx send `/api` and
  `/socket.io` straight to uhub-api, skipping Apache (the bigger win); (3) both. Measure with the 13.047 load test before and after.
- **Done when:** the chosen change is live and a load test of at least 200 open uHubs stays smooth.

### [ ] Quest 51: ⚠ TOP OF SECURITY. Follow-up to the `/data` database leak (found 2026-12-12)
- **Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16):** needs Salem on the server or in an account, so it waits until Salem is ready.
- **Code it touches (13.058):** `uhub-api/server/index.ts` (`/data` static folders), VPS access logs, `auth-middleware.ts` (`JWT_SECRET`).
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

### [ ] Quest 134: Make sure the visitor address used for limits can't be faked (security, top; Salem B, 2026-12-15, 13.060)
- **Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16):** needs Salem on the server or in an account, so it waits until Salem is ready.
- **Code it touches:** `uhub-api/server/client-address.ts` (`clientAddress`, `hashAddress`), everything that uses it (`auth.ts` login lock +
  sign-up limits, `site-bans.ts`, `unionradio.ts` logged-out posters, `community.ts`), the nginx + Apache proxy settings on the VPS.
- **Why:** in the preview test (13.059), a made-up address in a request header was taken as the visitor's address, which is how the sign-up
  limits could be tested from one computer. In production the real proxies should add the true address, but this has not been checked there.
- **What:** confirm on the VPS which proxy adds the address and in what order; trust only our own proxies (nginx → Apache) and ignore
  anything a visitor sends; make sure uhub-api can't be reached except through them; add a test that a made-up header can't dodge the
  sign-up limit, the login lock or a ban. (Details are kept short on purpose: the repo is public.)
- **Done when:** a made-up address header changes nothing in production, checked after a push.

### [ ] Quest 86: Walk through every volume and database: what each holds, how to protect it, speed and redundancy (security; Salem DD, 2026-12-14)
- **Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16):** needs Salem on the server or in an account, so it waits until Salem is ready.
- **Code it touches (13.058):** `docker-compose.yml` volumes, `uhub-api/scripts/init-data.cjs`, the 4 SQLite files + pantry DB, README 14–15.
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

### [ ] Quest 49: Move the database connection settings off the private server folder (~~FIRST security quest~~ out of date: right after Quests 51–53; 6-E)
- **Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16):** needs Salem on the server or in an account, so it waits until Salem is ready.
- **Code it touches (13.058):** `local-preview/db.Conn.Ver01.php` (protected) and the private copy on the VPS, front-page.php loader (protected), compose env.
- **What:** `db.Conn.Ver01.php` (in `/root/private-includes`, never in git because the repo is public) holds the legacy PHP database connection.
  Salem likes where it is for now; it stays untouched until this quest.
- **Plan:** move the settings into the VPS environment / secrets, out of Hostinger's private folder, and deal with everything this brings up (Quests 38, 43).
- ~~**Start of Part 4:** this is the quest that begins security.~~ Out of date (2026-12-12): Salem moved Quest 51 (the `/data` follow-up) to the top of security, then 52 and 53. This quest comes right after them.

### [ ] Quest 27: Review the VPS env together (1-E, 1-F)
- **Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16):** needs Salem on the server or in an account, so it waits until Salem is ready.
- **Code it touches (13.058):** `.env` on the VPS, `docker-compose.yml` `environment:`, `auth-middleware.ts` (`JWT_SECRET`).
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

~~Quest 150 was here.~~ Moved to just before Quest 36 (firewall), Salem 2026-12-16.

~~Quest 28 and Quest 29 were here.~~ Out of date (2026-12-13): moved up, right after Quest 60, next to the database quests (Salem).

### [~] Quest 36: Firewalls so bots can't reach Docker services (1-AA, 2-C) ← LAST security quest (Salem, 2026-12-12)
- **Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16):** needs Salem on the server or in an account, so it waits until Salem is ready.
- **V3.06 (README 21.015, 21.022): port 4002 now on 127.0.0.1; the firewall guide and steps are in README 21.022 and 21.023 step 10.**
- **Code it touches (13.058):** VPS firewall (ufw/Hostinger), `docker-compose.yml` `ports:` (bind to 127.0.0.1).
- **Plan:**
  - VPS firewall: allow only SSH (key-only, ideally with fail2ban), 80 and 443.
  - **Note:** production [docker-compose.yml](docker-compose.yml) publishes `"4002:80"` on **all** interfaces, and Docker-published ports bypass `ufw`. Bind it to `127.0.0.1:4002:80` so only the host's nginx reaches it. Then check from outside that `http://<VPS IP>:4002/` no longer answers (the IP is in README section 15).
  - The sqlite-web ports are already loopback-only.
  - Also use Hostinger's VPS firewall.
  - **Hostinger CDN WAF** (free, currently **off** per Kodee): turn it on for the WordPress site once Quest 4 confirms the setup.
  - Moved to the end of security at Salem's request (2026-12-12). A firewall does not fix leaks through the website port itself (see Quests 51–52), so it comes after them.

### [~] Quest 118: Turn this site into an app for Apple and Android (Salem OO, 2026-12-14, 13.056)
- **Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16):** needs Salem on the server or in an account, so it waits until Salem is ready.
- **Built in V3.06 (README 21.017, 21.021): install-as-app, Android and iPhone projects, Android build action. Store accounts and builds: README 21.023 step 13.**
- **Code it touches (13.058):** New `includes/uhub/public/manifest.webmanifest` + icons + service worker, `includes/uhub/src/main.tsx` (register), front-page.php `<head>` link (protected); later a Capacitor wrapper.
- **What:** members install uminion.com like an app on iPhone/iPad and Android phones.
- **Look into (in this order, cheapest first):** (1) an installable web app (PWA: a manifest + icons + a service worker; Android installs it
  from the browser, iPhone via "Add to Home Screen"; push notifications work on both since iOS 16.4 for installed web apps, ties in with
  Quest 65); (2) a thin app wrapper (for example Capacitor) to be in the App Store / Google Play, which needs developer accounts, store reviews
  and privacy labels (Quest 63); (3) a fully native app (much more work). The uHub is already a React app, so (1) and (2) reuse it.
- **Watch out:** audio while the phone is locked (UnionRadio uses Media Session already), sign-in cookies inside a wrapper, and the store
  rules about user content (reports, blocking and removal already exist).
- **13.057 note:** the uHub already works at phone width (Admin Hub too since 13.057), so an installable web app (step 1) mostly needs the
  manifest, icons, a service worker that never caches API answers, and a test on a real iPhone + Android phone.

### [ ] Quest 43: Move content out of the server's private folder into proper, versioned places (4-C)
- **Moved to Part 8, Secondary Optional Quests, by Salem (2026-12-16):** needs Salem on the server or in an account, so it waits until Salem is ready.
- **Code it touches (13.058):** `/root/private-includes` (VPS), `docker-compose.yml`, Dockerfiles, `db.Conn.Ver01.php` (private), README 14–15.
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
