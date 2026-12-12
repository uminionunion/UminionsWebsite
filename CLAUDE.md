# CLAUDE.md — working notes for AI coding sessions

Loaded automatically at the start of every Claude Code session in this repo. Keep it short and current.
The full architecture guide is [README.md](README.md); the code is the final authority. **After every change
we make, update the "Change log" and any section below that the change affects.**

## Architecture in one screen

- WordPress (Astra child theme, MySQL) serves the page: `wp-content/themes/astra-child/front-page.php`
  (~13k lines: legacy PHP login, CSS, legacy UnionRadio JS calling `includes/*.php`). Production mounts
  `/root/private-includes` over `includes/`, so the live PHP endpoints are NOT necessarily the repo copies.
- uHub = React/Vite app in `includes/uhub` mounted into `#emojiLineForGitHubQuest34onFrontPage001`.
  Almost all UI lives in `src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx` (~6k lines).
  The MemeBox is a SEPARATE React root (`TheMemeBoxRenderer.tsx`); auth is a module-level store (`hooks/useAuth.tsx`).
- uHub API = Express 5 + Kysely + Socket.IO in `uhub-api` (port 4001). SQLite: `database.sqlite` (accounts/most data),
  `memebox.sqlite`, `usersAddedProfileAndCoverImages.sqlite`; media under `DATA_DIRECTORY/uploads`.
  Schema changes go in `scripts/init-data.cjs` (idempotent), not only `server/db-types.ts`.
- Pantry Finder: `includes/pantry-finder` (also imported directly into uHub) + `pantry-api` (port 4000, own SQLite).
- Apache proxies `/api`, `/socket.io`, `/data` → uhub-api and `/pantry-api` → pantry-api.

## Rules that bite

- **Frontend `dist/` is committed and is what ships.** After editing `includes/uhub/src` (or pantry components
  used by uHub) run `npm.cmd run build` in `includes/uhub` and commit `dist/`. Docker does not run Vite.
- **`node_modules` is tracked in git** (despite `.gitignore`). `npm ci` rewrites thousands of tracked files
  (mostly line endings). After installing, `git checkout -- <pkg>/node_modules` to drop that churn; the
  newly added ignored packages remain. Local `includes/uhub/node_modules` needed `npm ci` (leaflet was missing);
  local `uhub-api/node_modules` lacks `sanitize-html` (breaks `startup-api.test.mjs` locally).
- Edit `MainUhubFeatureV001…` files. `MainHubUpgradeV001ForMyProfileModal`, `…SisterUnionRoutes`, `MyStoreView`,
  `MyStoreAddProductForm`, `MyStoreProductSection` are unused.
- 10,000 buttons: page→slot map `hardCodedCustomButtonPages` + `additional-hard-coded-custom-button-pages.ts`;
  all clicks go through `activateCustomButton()`. Center view = `centerView` + `broadcastView`.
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
  (README section 7). Next: Salem checks the preview and pushes, then Quest 47 when the
  uHub uploads folder arrives. **Pictures architecture: README section 5 "Uploads and pictures"** (files not base64; WebP on screen,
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
  `/root/private-includes`. Later contributors start at README section 16.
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
  sections 14–15 = Salem's VPS docs; later contributors use section 16, 17, …) with how to undo it, AND a line in the log below.
- Salem pushes to GitHub after checking the local preview. Before launching the preview, stop the old
  `F:\testing002` stack (`docker compose -p uminionswebsite stop`; it has `restart: always` and holds port 4002).
  The launcher rebuilds `includes/pantry-finder/dist` with line-ending noise: `git checkout -- includes/pantry-finder/dist`.

## Change log (newest first; full entries with undo steps in README.md section 13)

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
