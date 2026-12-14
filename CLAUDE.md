# CLAUDE.md — working notes for AI coding sessions

Loaded automatically at the start of every Claude Code session in this repo. Keep it short and current.
The full architecture guide is [README.md](README.md); the code is the final authority. **After every change
we make, update the "Change log" and any section below that the change affects.**

## Architecture in one screen

- WordPress (Astra child theme, MySQL) serves the page: `wp-content/themes/astra-child/front-page.php`
  (~13k lines: legacy PHP login, CSS, legacy UnionRadio JS calling `includes/*.php`). Production mounts
  `/root/private-includes` over `includes/`, so the live PHP endpoints are NOT necessarily the repo copies.
- uHub = React/Vite app in `includes/uhub` mounted into `#emojiLineForGitHubQuest34onFrontPage001`.
  The hub is `src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx` (~2.3k lines since 13.041; pieces in `features/hub/`, `features/custom-buttons/`, `features/unionradio/`, map in README section 4); the stores window is
  `QuadrantsModal.tsx` (13.031). Pantry + UmiMatch maps load from `dist/chunks/` only when opened (13.032); Million-Pixel,
  Snake (13.036), the Admin Hub (`AdminHub.tsx`, 13.038) and UmiMatch (own folder `src/features/umimatch/`, README section 17, 13.040) too. **`dist/uhub.js` is only a loader for `chunks/main-<hash>.js`;
  nothing may import `uhub.js`** (WordPress adds `?ver=`, so importing it ran the uHub twice and broke Log In, 13.038).
  Site-picture addresses get `?v=<fingerprint>` automatically (vite.config.js plugin, `sitePicture()`, front-page.php `ob_start`, 13.038).
  The MemeBox is a SEPARATE React root (`TheMemeBoxRenderer.tsx`); auth is a module-level store (`hooks/useAuth.tsx`).
- uHub API = Express 5 + Kysely + Socket.IO in `uhub-api` (port 4001). SQLite: `database.sqlite` (accounts/most data),
  `memebox.sqlite`, `usersAddedProfileAndCoverImages.sqlite`; media under `DATA_DIRECTORY/uploads`.
  Schema changes go in `scripts/init-data.cjs` (idempotent), not only `server/db-types.ts`.
  Logs + site health (13.044): `server/monitor.ts` + `monitor-db.ts` → own `logs.sqlite` (raw 7 d, errors 90 d, monthly totals kept);
  shown in the Traffic window's ~~11~~ 14 pages (`features/hub/TrafficModal.tsx` + `HealthPages.tsx`); browser side `lib/site-monitor.ts`.
  13.045: `server/monitor-extras.ts` (members/funnel, alerts after 2 failed checks → WP emails admin, backups age, per-container numbers);
  WP routes in `astra-child/inc/uminion-traffic.php` (`store-health`, inside-Docker-only `container` + `alert-mail`).
  13.046: `db-health.ts` (databases + ports page; **schema guard**: `scripts/schema-list.cjs` turns `db-types.ts` into `schema-expected.ts`
  at `prebuild`, compared with the real DBs on start + every 5 min; **after changing db-types.ts run `node scripts/schema-list.cjs`** and add the
  column in init-data.cjs), `memebox-stats.ts`, `umimatch-stats.ts`. User 3's MemeBox uploads over 20 files → `MemeBoxPostQueue` (memes.ts).
- Bans (13.047): `server/site-bans.ts` (`users.is_permabanned` / `is_banned_from_umimatch` 0/1, 30 s cache, `/api/ban-status`, refuses
  PermaBanned requests + sockets); browser `lib/ban-status.ts` + `components/BanNotice.tsx` (black/orange notice). User 1 is never banned.
- Friends/DMs/blocks/community reports (13.044): `server/friends.ts` + `community.ts` (talking ban), `features/friends/` (`PersonActions.tsx` =
  the buttons behind every clicked name). Chat room allow-list: `server/chat-rooms.ts` (sockets may only join the 30 pages' rooms 1–7).
- Pantry Finder: `includes/pantry-finder` (also imported directly into uHub) + `pantry-api` (port 4000, own SQLite).
- Apache proxies `/api`, `/socket.io`, `/data` → uhub-api and `/pantry-api` → pantry-api.

## Rules that bite

- **Frontend `dist/` is committed and is what ships.** After editing `includes/uhub/src` (or pantry components
  used by uHub) run `npm.cmd run build` in `includes/uhub` and commit `dist/`. Docker does not run Vite.
- **`node_modules` is no longer tracked** (13.033, Quest 21; it used to be, and `npm ci` rewrote thousands of files).
  `dist/chunks/` IS committed with `dist/`. Local `includes/uhub/node_modules` needed `npm ci` (leaflet was missing);
  ~~local `uhub-api/node_modules` lacks `sanitize-html`~~ (out of date, 13.047: `npm ci` there fixed it; sharp too).
- Edit `MainUhubFeatureV001…` files. The five unused components were deleted (13.029); the six old `MainHubUpgradeV001For…` files too (13.039).
- Preview vs production: README section 16 "Preview vs production: how they are kept apart" (13.040; was in section 8). Only separate computers + Compose files keep them apart until Quest 40.
- **The "u" in front of every username is core to the site (Salem, 2026-12-14): never remove it.** Sign-up stores `'u' + username`
  (`uhub-api/server/auth.ts`, `prefixedUsername`); keep it in every refactor, migration and test.
- One login check: `uhub-api/server/auth-middleware.ts` (`authenticate`, `readTokenUser`, `JWT_SECRET`) (13.029).
- 10,000 buttons: `features/custom-buttons/` (pages = `custom-button-pages.ts` + `additional-hard-coded-custom-button-pages.ts`, actions =
  `runCustomButton`, look = `CustomButtonGrid.tsx`); all clicks go through the hub's `activateCustomButton()` (README section 3). Center view = `centerView` + `broadcastView`.
- Roles: `is_high_high_high_admin` (top: main store, Admin Hub, UnionNews#14 images) > `is_high_high_admin`
  (regional stores 1–30) > `is_high_admin`.
- Deploy: push/merge to `main` → `.github/workflows/deploy.yml` → `scripts/deploy-vps.sh` on the Hostinger VPS
  (Docker Compose rebuild, health checks, served-bundle byte check). Salem pushes; Claude does not.
- Tests: `node --experimental-vm-modules --test tests\<file>.test.mjs` from `uhub-api`.

## Work plan and Salem's decisions

- **All planned work lives in [Quests-To-Tackle-On-Before-3rd-Birthday.md](Quests-To-Tackle-On-Before-3rd-Birthday.md),
  in priority order (lag → stores/WooCommerce → reliability → security last).** Do one quest at a time, and only
  after Salem gives the go-ahead. Quest numbers are permanent IDs; file order = priority. Done in preview: 39, 44, 1, 50 (code),
  2, 8, 45, 46, 6, 7, 9; partly 3, 10, 13, 14, 42 (13.011–13.024; final lag batch = 13.024). Pictures: no queues, skeletons while loading
  (README section 7). Lag work called done for the birthday (13.027). Batch 1 pushed by Salem. 13.038 pushed (V3.4.04); Quest 42 done (Salem, production).
  Quest 3 done (Salem, production). Quests 12 + 25 ticked (13.040). **UmiMatch done before UnionRadio (Quest 62, 13.040; also did 31–33):** next is UnionRadio (48), then WooCommerce, then security. Caching quests 5 + 11 are in Part 2 (WooCommerce); 47, 50, 10 in Optional Extras; 21 in Security. **Pictures architecture: README section 5 "Uploads and pictures"** (files not base64; WebP on screen,
  original on click; originals in `DATA_DIRECTORY/originals`; `/data` serves picture folders only). UnionRadio is PAUSED until
  Quest 48 (`UNIONRADIO_PAUSED` / `UNION_RADIO_PAUSED`). `db.Conn.Ver01.php` stays in the private folder until Quest 49. Security starts with Quest 51 (/data follow-up); firewall (36) is last.
- README 13.000 "Open warnings" (first in section 13) lists open dangers (no code-level preview/production guard → Quest 40;
  Million-Pixel free tickets → Quest 17). A quest that fixes a warning removes it in its section 13 entry.
- Canonical domain is **uminion.com** (page001.uminion.com doesn't exist). No `page001` anywhere: links, DB rows,
  AND internal identifiers like `emojiLineForGitHubQuest34onFrontPage001` get renamed (Quest 15).
  Cart links are `https://uminion.com/cart?add-to-cart=SKU`.
- MemeBox redesign (Quest 2): 10 posts + up to 10 user posts, load just in time, rotate entries, comments on demand.
  Salem rejected: sharing one copy of posts across MemeBoxes, and paginating posts.
- Million-Pixel must give NO free PixelTickets (currently `ensureInventory` grants 1000); tickets only via a verified
  payment webhook (Quest 17). There are no webhooks anywhere in the code yet.
- **VPS map: README sections 14 + 15 (Salem's, authoritative).** Stack `uminionclassicv001` serves uminion.com incl.
  WordPress+WooCommerce (`uminiondb` in shared `container_uminionmysql`). Never prune volumes / `down -v`; never touch
  `/root/private-includes`. Later contributors start at README section 18 (16 = preview vs production, 17 = UmiMatch,
  19 = production logs review, 13.047).
- **Prod WordPress `/var/www/html` is an ANONYMOUS volume** (holds WooCommerce + Astra parent + uploads). `up -d` keeps it;
  `compose down` then `up` loses it → README 13.000 warning #3, Quest 41. deploy-vps.sh only uses `up -d` (safe).
- **Preview currently holds a PRODUCTION DATA COPY** (README 13.010) for lag work. Never copy it into the repo; restore the
  preview from the `uminion-preview-backup_*_before_proddata` volumes when the lag batches are done.
- Repo is PUBLIC on GitHub: never put secrets, and think twice about exploit detail, in committed docs.
- Hosting settled (Quest 4, 13.009): uminion.com + www → VPS 72.61.7.100 (nginx → Apache WP → Express). uminion.com 301s to www.
  The Business Web Hosting/LiteSpeed plan only serves the old page001 subdomain (expired SSL), so its cache settings
  don't affect the live site. Never run `docker prune`. Cloudflare is not approved yet.
- **Lag tracker (preview only, Quest 39):** open `http://localhost:4002/?lagtrace=1`; read with
  `node local-preview/lag-watch.mjs` (live) or `--report` / `--report --last` / `--clear`. Server side is
  `uhub-api/server/lag-trace.ts`, active only with `UMINION_LAGTRACE=1` (preview compose). Measure before/after every lag fix.
- Every change: add the next numbered entry to README.md section 13 (13.001, 13.002, …; section 13 = Salem + Claude,
  sections 14–15 = Salem's VPS docs; sections 16–17 = preview-vs-production and UmiMatch guides; later contributors use section 18, 19, …) with how to undo it, AND a line in the log below.
- Salem pushes to GitHub after checking the local preview. Before launching the preview, stop the old
  `F:\testing002` stack (`docker compose -p uminionswebsite stop`; it has `restart: always` and holds port 4002).
  The launcher rebuilds `includes/pantry-finder/dist` with line-ending noise: `git checkout -- includes/pantry-finder/dist`.

## Change log (newest first; full entries with undo steps in README.md section 13)

- 13.050 2026-12-14 — UmiMatch "Undiscoverable" switch (off by default; out of Discover/map/new swipes, matches + chats keep working);
  UmiMatch switches readable (front-page `label` opacity leak); **all 600 preview throwaway accounts (ids 23–622) and their data/files removed**.

- 13.049 2026-12-14 — Front-page big U centred in the visible window (`#uhub-body-avatar` max-width); page min-width 1275 px unchanged.

- 13.048 2026-12-14 — UmiMatch map fog: grey mist → heat colours (hot red core, orange swirls, amber edge); "u" username prefix is core (rule).

- 13.047 2026-12-14 — Bans as 0/1 switches on `users` (flip by hand in uhub-sqlite-web; PermaBan = whole site + black/orange notice, UmiMatch ban =
  notice on the UmiMatch button); UmiMatch match list reads only the newest message per match + live list updates; heavy load test (API ~10 ms/request;
  Apache prefork workers are the limit → Quest 88); `scripts/logs-review.cjs` + README section 19 (**when production logs are brought over, review
  them and report what needs addressing**); local `npm ci` (sharp works, 101/0 tests); UnionRadio findings + Quests 78–82 (not built), 83–87;
  Quest 73 → Part 2 "WooCommerce email". More preview throwaways `q47…`.

- 13.046 2026-12-13 — Traffic pages 12 UmiMatch, 13 MemeBox (clicks, votes, views per post, 24 h–1 year; `MemeBoxPostViews`), 14 Databases + ports
  (up/down, every port + where to change it); schema guard (68 tables / 468 columns checked on start + every 5 min, alert on a gap; init-data now
  adds `users.phone_number` + 3 episode tables for old DBs); user 3 uploads >20 files → "." posts of 20, 5 min apart (`MemeBoxPostQueue`);
  PermaBan never saves the admin's own address. Quests 73 (mail plugin), 74 (MemeBox upload cleaning), 75 (more alerts), 76 (>10 per post), 77 (sharp).

- 13.045 2026-12-13 — MemeBox: new members could not post (stale `users` foreign key inside memebox.sqlite; repaired once on start after a backup,
  `dropStaleUserReferences`); MOV accepted (stored as MP4); user 3 has no per-meme file limit; JPG/PNG/GIF/MOV + WebP-on-screen/original-on-click
  checked, test posts deleted. Traffic pages 10 (members, funnel, come-backs) + 11 (WooCommerce, email), alerts (2 failures → email + red dot),
  backup age, per-container numbers; `users.signed_up_at`. PermaBan stays ON. Optional Quest 72 (z-index ladder). More throwaways `t45…`.

- 13.044 2026-12-13 — Big pre-prod test (API 154/154, browser 31/31, preview only); Friends rebuilt (requests, friends-only DMs, block, report,
  Admin Hub → Reports with talking ban); chat sockets limited to real rooms (could join private rooms), anonymous names no longer show the account
  number; popovers on top layer; PermaBan ON + Lift ban; reactionEmojisButton → Admin Hub; Traffic window 9 health pages + `logs.sqlite`;
  Quests 70 (exposed keys) + 71 (row-level security). More preview throwaways `t44…`/`ut44u…`.

- 13.043 2026-12-13 — UmiMatch round 4: night-lights map + fog (misty until swiped through; newcomers re-fog), photo likes (+note), voice notes
  (1/day = a like; heard after matching; Keep/Delete/Report; 7 days), Make Art Together (random games only; once per match; `UmiMatchArt.tsx`),
  admin-uploaded reaction emojis (reactionEmojisButton). No swipe sounds; no game picking (Salem). More preview throwaways `umi4…`.

- 13.042 2026-12-13 — TrafficButton (uHub top-left quadrant, old "Admin Coming Soon" slot → `hub/TrafficModal.tsx`; WordPress counts in `astra-child/inc/uminion-traffic.php` and answers `/?rest_route=/uminion/v1/traffic` only after uhub-api confirms a high-high-high admin; counts only); UmiMatch round 3
  (prompts + answer likes, voice, photo backs, interests, intention, game invites/matches + tic-tac-toe, reactions (README 17.1), scam shield +
  scamMessagesButton, heat map/pulse/drawn area/hide town+marker, arrows, Supah 3/day, PermaBan OFF until Quest 66); MemeBox re-open fix; Quests 63/66–69.

- 13.041 2026-12-13 — Hub split (custom-buttons/, hub/, unionradio/; Home + About/Terms windows lazy); carousel lists fetched once + 60 s server cache;
  UmiMatch round 2 (never-signed-up rows deleted on start, one-step undo, Supah-Interested, swipe-only match screen, profile view, no read receipts,
  notifications, user-1 Reports with archive/delete/removeUser/PermaBan + weekly packing); Quests 16/20/28/29/62/63 notes, new 64 (CSS) + 65 (push).
  Throwaway accounts UmiTester01–20 exist in the LOCAL preview only — remind Salem to delete them (preview restore does it).

- 13.040 2026-12-12 — Quest 62 UmiMatch overhaul (Settings save bug: missing columns; own lazy folder `features/umimatch/`; rounded location; Discover filters/undo;
  match-only live messages; block/report; 18+ gate; photo checks); Quests 12/25/31–33 ticked; README section 16 (preview vs production) + 17 (UmiMatch); Quest 63 (privacy).

- 13.039 2026-12-12 — Six old `MainHubUpgradeV001For…` files deleted (nothing connected); Quest 42 done, warning #5 removed; README preview-vs-production section; Quests 60 (security) + 61 (extras).

- 13.038 2026-12-12 — uHub ran twice in prod (chunks imported `uhub.js` w/o `?ver`) → loader entry `boot.ts` + boot guard; site pictures get `?v=`;
  Admin Hub → `AdminHub.tsx` (lazy); six old files rechecked + commented; quest moves (3 done; 5/11 → Part 2; 50/47/10 → Extras; 21 → Security; 54 → Extras top 10).

- 13.037 2026-12-12 — Quest 18 moved to Optional Extras (Salem).
- 13.036 2026-12-12 — Quest 25 step 2: Million-Pixel → `MillionPixelView.tsx`, Snake (+ its state) → `SnakeGame.tsx`, both lazy-loaded.
- 13.035 2026-12-12 — Read-only production checks: HTTP/2 on, nginx gzips uhub.js, WebSocket handshake 101 (Quest 42 nginx step not needed).
- 13.034 2026-12-12 — Quests file: 13 + 14 called done; 20/41/19 → top of Optional Extras, 11 → its end; Quest 54 tracking ideas.
- 13.033 2026-12-12 — Quest 21 (part): 42,038 `node_modules` files untracked (`git rm --cached`); tracked DBs left for a VPS check.
- 13.032 2026-12-12 — Quest 12 (part): Pantry/UmiMatch maps lazy-loaded into `dist/chunks/`; `uhub.js` 1.29 → 0.91 MB.
- 13.031 2026-12-12 — Quest 25 step 1: stores window → `QuadrantsModal.tsx`; `ALL_STORES`/`Product` → `stores-data.ts`.
- 13.030 2026-12-12 — Quest 5 code side (year-long cache for WebP copies, versioned bundle, chunks; 7 days broadcast pictures); Quest 10 favicons.
- 13.029 2026-12-12 — Quests 22/23/24: five unused files deleted, debug patches removed, one login check + secret reader.
- 13.028 2026-12-12 — Quest 59: chat shows newest 10 of today fast (one connection, remembered rooms, empty room no longer spins).
- 13.027 2026-12-12 — Lag work called done for the birthday (Salem); new Quest 59 (chat shows newest messages fast) is NEXT after the push.
- 13.026 2026-12-12 — Lag session 5: stores window 654 ms → 79–109 ms (batched 31-store load, page-change transitions, Everything list in steps).
- 13.025 2026-12-12 — Standalone pantry bundle rebuilt; Quests Part 5 "Optional Extras" (56–58, after security); emoji cache note in Quest 5.
- 13.024 2026-12-12 — Final lag batch: no picture queues (stores load all at once), skeletons instead of loading text, pantry fetched
  once + gzip + canvas pins (all at once), 1.5 s countdown, chat WebSocket verified, per-carousel timers (no `flushSync`), more WebP; Quest 55 added.
- 13.023 2026-12-12 — Security reordered: 51 (/data follow-up) on top, new 52 (close all openings), 53 (DBs in own folder), then 49; firewall 36 last; new 54 (logs, 7 days, before security).
- 13.022 2026-12-12 — Quests file: Quest 47 moved to Part 2 (after Quest 16) with picture-handling notes; new security Quest 51 (lock down /data).
- 13.021 2026-12-12 — `/data` serves only picture folders (it served the whole data folder); README 13.000 warning #4 until pushed.
- 13.020 2026-12-12 — Quests 6/7/9: error-only query log, WAL on both SQLite connections, chat index, uploads to temp files.
- 13.019 2026-12-12 — Quests 14/42: 7-day cache headers for site pictures (Apache `headers`); chat polling → WebSocket upgrade.
- 13.018 2026-12-12 — Quest 46: 10,000-button grid redraws alone while scrolling (CustomButtonGridHost + tiny store).
- 13.017 2026-12-12 — Quests 3/10/45: `picture-assets.ts` WebP copies of uploads; product thumbnails load near screen, 90 s timeout.
- 13.016 2026-12-12 — Quests 2/8: MemeBox feed 10+10 batched (26.2 MB → 3.9 KB); base64 pictures moved to files (backup first).
- 13.015 2026-12-12 — Quest 50: /includes pictures → WebP; lossless originals store (`make-original-pictures.cjs`, VPS step in
  README); tapestry retired (T-shirt); UnionRadio paused; Quests 48–50 added.
- 13.014 2026-12-12 — Lag session 3 after L1: 312 MB (236 MB = MemeBox feed × 9), worst freeze 4.6 s. Added Quest 46 (10,000-button
  scroll redraws hub) and Quest 47 (preview data copy lacks uHub `uploads/` → 440 product images 404 in preview only).
- 13.013 2026-12-12 — Quest 1: removed the forced reload 6 s after first visit (`main.tsx`); old test kept struck out as
  "out of date". Rebuilt `dist/`.
- 13.012 2026-12-12 — Quest 44: store pictures shown as small WebP copies from `/includesUserPictures/` (in git, copied by both
  Dockerfiles; made by `scripts/make-web-pictures.cjs`); clicking a zoomable image opens the original (`data-original`).
  init-data migration `web-pictures-v1` rewrites saved carousel/broadcast links. Added Quest 45.
- 13.011 2026-12-12 — Quest 39 DONE: prod-data baseline (780 MB, 400 s freezes, API 57.7 s). #1 culprit = 378 MB/40 MB PNGs in
  /StoreProductsAndImagery → new Quest 44; recommended lag order is at the top of Quests Part 1.
- 2026-12-12 — Added Quest 43 (very last, after security): move content out of /root/private-includes. Idle sample:
  page froze 69 s in 6 min (worst 29.5 s) with prod data.
- 13.010 2026-12-11 — Prod data copy loaded into LOCAL preview volumes only (never in repo/git); restore steps in README.
  Found: /api/memes/posts/viral = 26.8 MB / ~10 s per request.
- 13.009 2026-12-11 — Quest 4 done: DNS/headers show the VPS serves uminion.com; page001 has an expired SSL cert.
- 13.008 2026-12-11 — Quest 39 part 1: preview-only lag tracker (browser meter + server tracker + lag-watch.mjs).
- 13.007 2026-12-11 — Added README section 15 (Salem's VPS architecture) + cross-check; warning #3 (anonymous WP
  volume); Quest 41; section-15 notes in Quests 4, 5, 15, 19, 20, 21, 27, 36.
- 13.006 2026-12-10 — Added README section 14: Salem's Hostinger VPS explanation (authoritative server map).
- 13.005 2026-12-10 — Moved the warnings block into README section 13 as 13.000 Open warnings.
- 13.004 2026-12-10 — README open warnings block; Quests 39 (lag tracking, top) and 40 (preview guard); Quest 17
  marked dangerous (keep the user-1 gate until done).
- 13.003 2026-12-10 — Quests upgraded to 38 (cache plan, UnionNews#14/store loading, Million-Pixel, Astra); README
  section 13 renumbered to 13.00N.
- 13.002 2026-12-10 — Added README section 13 (Change log), this file and the Quests file.
- 13.001 2026-12-10 — Re-enabled uHub Log In / Sign Up (reverted the `AUTH_FLOW_DISABLED` / disabled-button change from
  commits b988c095 + 8a1facb9 in `App.tsx` and the main hub file; rebuilt `dist/`). Verified in local preview;
  Salem pushed and confirmed it working in production on 2026-12-11.
